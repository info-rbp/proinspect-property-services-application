import { randomUUID } from 'node:crypto';
import {
  field,
  choice,
  requestInput,
  teams,
  priorities,
  transitions,
  attachmentType,
} from '../tenant-portal/domain.mjs';
import { SERVICE_INTERESTS } from '../onboarding/public/workflows.mjs';
import { ticket, propertiesFor, approvals } from './access.mjs';
import { rows, one, fail, missing, uuid, audit } from './db.mjs';
import { checkClosure, quotationContext, withdrawQuote, lifecycleEvent } from './admin-lifecycle.mjs';

const open = (record) => !['Resolved', 'Closed'].includes(record.status);
const checkRevision = (form, record) => {
  if (String(record.revision) !== form.get('revision'))
    fail(409, 'This record has changed. Reload before saving.');
};
const notify = (db, id, event, recipient) =>
  db.query("INSERT INTO portal.outbox(request_id,kind,event,recipient) VALUES($1,'email',$2,$3)", [
    id,
    event,
    recipient,
  ]);
const addMessage = (db, id, actor, audience, body) =>
  db.query('INSERT INTO portal.messages(request_id,author,audience,body) VALUES($1,$2,$3,$4)', [
    id,
    actor,
    audience,
    body,
  ]);
const touch = (db, id) =>
  db.query('UPDATE portal.requests SET revision=revision+1,updated=now() WHERE id=$1', [id]);
const money = (value) => {
  if (typeof value !== 'string' || !/^\d{1,7}(\.\d{1,2})?$/.test(value))
    fail(400, 'Enter a valid AUD amount.');
  const [whole, cents = ''] = value.split('.'),
    n = Number(whole) * 100 + Number(cents.padEnd(2, '0'));
  if (n > 100000000) fail(400, 'The amount exceeds the supported limit.');
  return n;
};
async function notifyStaff(db, r, event) {
  await db.query(
    `INSERT INTO portal.outbox(request_id,kind,event,recipient)
    SELECT $1,'email',$2,g.account_id FROM portal.property_access g JOIN portal.accounts a ON a.id=g.account_id
    WHERE g.property_id=$3 AND g.role='admin' AND g.can_manage AND (NOT $4 OR g.can_sensitive) AND a.enabled`,
    [r.id, event, r.property_id, r.sensitive],
  );
}
export async function createRequest(db, user, role, form, kind) {
  if (!['tenant', 'client'].includes(role)) missing();
  const homes = await propertiesFor(db, user, role);
  let home, input;
  if (role === 'tenant') {
    home = homes.find((h) => h.tenancy_id === form.get('tenancy') && h.tenancy_active) ?? missing();
    input = requestInput(form);
    if (
      input.urgentKind !== 'Not applicable' &&
      (input.priority !== 'Urgent' || input.category !== 'Maintenance & repairs')
    )
      fail(400, 'Select an urgent repair for this classification.');
  } else {
    home = homes.find((h) => h.id === form.get('property') && h.can_manage) ?? missing();
    const service =
      kind === 'service'
        ? choice(form.get('service'), Object.keys(SERVICE_INTERESTS[home.sector] ?? {}), 'service')
        : '';
    input = {
      category: kind === 'service' ? 'Service instruction' : 'Client support',
      subtype: service,
      title: field(form.get('subject'), 'Subject', 120),
      description: field(form.get('description'), 'Details', 2000),
      context: '',
      preference: 'Portal message',
      priority: 'Routine',
      urgentKind: 'Not applicable',
    };
  }
  const sensitive =
    input.category === 'Other assistance' &&
    ['Complaint', 'Accessibility requirements'].includes(input.subtype);
  const r = await one(
    db,
    `INSERT INTO portal.requests(property_id,tenancy_id,owner_id,source,kind,category,subtype,subject,context,preference,priority,urgent_kind,sensitive)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [
      home.id,
      home.tenancy_id ?? null,
      user.id,
      role,
      kind,
      input.category,
      input.subtype,
      input.title,
      input.context,
      input.preference,
      input.priority,
      input.urgentKind,
      sensitive,
    ],
  );
  await addMessage(db, r.id, user.id, role, input.description);
  await audit(db, user.id, 'request_created', r.id);
  await notify(db, r.id, 'request_received', user.id);
  await notifyStaff(
    db,
    r,
    input.priority === 'Urgent' ? 'urgent_triage_required' : 'triage_required',
  );
  return r.id;
}
async function eligibleClients(db, r, permission) {
  const people = await rows(
    db,
    `SELECT a.id,a.label,g.can_approve,g.approval_limit_cents FROM portal.property_access g JOIN portal.accounts a ON a.id=g.account_id
    WHERE g.property_id=$1 AND g.role='client' AND a.enabled AND ($2 OR a.id=$3) ORDER BY a.label`,
    [r.property_id, r.shared_client, r.owner_id],
  );
  return permission === 'approve' ? people.filter((p) => p.can_approve) : people;
}
export async function detail(db, user, role, r) {
  const [messages, files, visits, decisions, clients] = await Promise.all([
    rows(
      db,
      `SELECT m.*,a.label AS author_name FROM portal.messages m JOIN portal.accounts a ON a.id=m.author
      WHERE request_id=$1 AND ($2='admin' OR audience=$2) ORDER BY m.id`,
      [r.id, role],
    ),
    rows(
      db,
      `SELECT id,filename,state FROM portal.attachments WHERE request_id=$1 AND ($2='admin' OR audience=$2) ORDER BY filename`,
      [r.id, role],
    ),
    rows(db, 'SELECT * FROM portal.appointments WHERE request_id=$1 ORDER BY starts DESC', [r.id]),
    approvals(db, user, role, r.id),
    role === 'admin' && r.can_manage ? eligibleClients(db, r) : [],
  ]);
  return { messages, files, visits, decisions, clients };
}
export async function changeRequest(db, user, role, id, action, form, {phase2=false}={}) {
  const r = await ticket(db, user, role, id, true);
  if (
    (role === 'tenant' && !r.tenancy_active) ||
    (role === 'client' && !r.can_manage && action !== 'decision')
  )
    missing();
  if (
    role === 'admin' &&
    !r.can_manage &&
    !['schedule', 'cancel-visit', 'document', 'work'].includes(action)
  )
    missing();
  if (action !== 'reply') checkRevision(form, r);
  const staff = () => {
    if (role !== 'admin' || !r.can_manage) missing();
  };
  const note = (name, max = 2000) => field(form.get(name), name, max);
  switch (action) {
    case 'reply': {
      if (!open(r)) fail(409, 'This request is closed to replies.');
      const choices = ['staff', r.source, ...(r.shared_client ? ['client'] : [])];
      const audience = role === 'admin' ? choice(form.get('audience'), choices, 'audience') : role;
      await addMessage(db, id, user.id, audience, note('message'));
      if (role !== 'admin') {
        await notifyStaff(db, r, 'tenant_reply');
        if (r.status === 'Action required')
          await db.query("UPDATE portal.requests SET status='In progress' WHERE id=$1", [id]);
      } else if (audience === r.source) await notify(db, id, 'staff_reply', r.owner_id);
      else if (audience === 'client')
        for (const client of await eligibleClients(db, r))
          await notify(db, id, 'staff_reply', client.id);
      break;
    }
    case 'triage': {
      staff();
      const status = choice(form.get('status'), [r.status, ...transitions[r.status]], 'status');
      const team = choice(form.get('team'), teams, 'team'),
        priority = choice(form.get('priority'), priorities, 'priority');
      if(phase2 && status!==r.status && ['Resolved','Closed'].includes(status)) await checkClosure(db,r);
      await db.query(
        'UPDATE portal.requests SET resolution_feedback=CASE WHEN status<>$2 THEN NULL ELSE resolution_feedback END,status=$2,team=$3,priority=$4 WHERE id=$1',
        [id, status, team, priority],
      );
      if (status !== r.status) {
        if(phase2)await lifecycleEvent(db,user,id,'status_transition',{previous:r.status,next:status,team});
        await notify(db, id, 'status_changed', r.owner_id);
      }
      break;
    }
    case 'share':
      staff();
      if (r.sensitive || !open(r)) missing();
      await db.query('UPDATE portal.requests SET shared_client=true WHERE id=$1', [id]);
      break;
    case 'acknowledge':
      staff();
      if (r.priority !== 'Urgent' || r.urgent_ack || !open(r))
        fail(409, 'This request does not need acknowledgement.');
      await db.query('UPDATE portal.requests SET urgent_ack=$2 WHERE id=$1', [
        id,
        note('details', 500),
      ]);
      await notify(db, id, 'urgent_acknowledged', r.owner_id);
      break;
    case 'resolution': {
      if (role !== r.source || r.status !== 'Resolved') missing();
      const decision = choice(form.get('decision'), ['Confirm', 'Reopen'], 'response');
      if (decision === 'Confirm' && r.resolution_feedback === 'Confirm') return id;
      await db.query('UPDATE portal.requests SET resolution_feedback=$2,status=$3 WHERE id=$1', [
        id,
        decision,
        decision === 'Reopen' ? 'In progress' : 'Resolved',
      ]);
      if (decision === 'Reopen') await addMessage(db, id, user.id, role, note('details', 1000));
      await notifyStaff(db, r, decision === 'Reopen' ? 'request_reopened' : 'resolution_confirmed');
      break;
    }
    case 'withdraw-quote': {
      if(!phase2)missing();staff();if(!open(r))missing();await withdrawQuote(db,user,r,form);break;
    }
    case 'quote': {
      staff();
      if (!open(r) || r.sensitive) missing();
      const cents = money(form.get('amount')),
        recipient = (await eligibleClients(db, r, 'approve')).find(
          (c) => c.id === form.get('recipient') && Number(c.approval_limit_cents) >= cents,
        );
      if (!recipient || recipient.id === user.id)
        fail(400, 'Choose a separate client with sufficient delegated authority.');
      const revision = phase2 ? await quotationContext(db,r,form) : null;
      const issued = await one(db,
        'INSERT INTO portal.approvals(request_id,property_id,issued_by,recipient,description,amount_cents) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
        [id, r.property_id, user.id, recipient.id, note('description'), cents],
      );
      if(revision){await db.query('INSERT INTO foundation.quotation_revisions(approval_id,previous_id,author,reason) VALUES($1,$2,$3,$4)',[issued.id,revision.previous,user.id,revision.reason]);await lifecycleEvent(db,user,id,'quotation_revised',{previous:revision.previous,approval:issued.id});}
      await notify(db, id, 'action_required', recipient.id);
      break;
    }
    case 'decision': {
      if (role !== 'client' || !open(r)) missing();
      const a = (await approvals(db, user, role, id)).find(
        (x) =>
          x.id === form.get('approval') &&
          x.can_approve &&
          Number(x.approval_limit_cents) >= Number(x.amount_cents),
      );
      if (!a || a.issued_by === user.id) missing();
      if (a.status !== 'Pending') fail(409, 'This quotation already has a decision.');
      const decision = choice(form.get('decision'), ['Approved', 'Declined'], 'decision');
      await db.query(
        'UPDATE portal.approvals SET status=$2,decided_by=$3,decided_at=now(),decision_note=$4 WHERE id=$1',
        [
          a.id,
          decision,
          user.id,
          field(form.get('details') ?? '', 'Details', 1000, decision === 'Declined'),
        ],
      );
      if (decision === 'Approved')
        await db.query('INSERT INTO portal.work_orders(approval_id) VALUES($1)', [a.id]);
      await notifyStaff(db, r, 'status_changed');
      break;
    }
    case 'work': {
      if (role !== 'admin' || !r.can_manage || !open(r)) missing();
      const a =
        (await approvals(db, user, role, id)).find(
          (x) => x.work_id === form.get('work') && x.status === 'Approved',
        ) ?? missing();
      const states = {
        Ready: ['In progress', 'Cancelled'],
        'In progress': ['Completed', 'Cancelled'],
      };
      const next = choice(form.get('status'), states[a.work_status] ?? [], 'work order status');
      if(phase2 && next==='Cancelled'){
        const reason=note('reason',1000);
        if(!r.can_schedule&&await one(db,'SELECT id FROM portal.appointments WHERE request_id=$1 AND active AND ends>now()',[id]))fail(409,'A scheduling-authorised staff member must cancel the appointment first.');
        await db.query('UPDATE portal.appointments SET active=false,updated=now() WHERE request_id=$1 AND active AND ends>now()',[id]);
        await lifecycleEvent(db,user,id,'work_cancelled',{work:a.work_id,reason});
        await notify(db,id,'status_changed',r.owner_id);if(a.recipient!==r.owner_id)await notify(db,id,'status_changed',a.recipient);
      }
      await db.query('UPDATE portal.work_orders SET status=$2 WHERE id=$1', [a.work_id, next]);
      break;
    }
    case 'schedule': {
      if (role !== 'admin' || !r.can_schedule || !open(r)) missing();
      const parse = (k) => {
        const s = form.get(k);
        if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s))
          fail(400, 'Enter the appointment in Perth time.');
        return new Date(s + ':00+08:00');
      };
      const start = parse('starts'),
        end = parse('ends');
      if (!(start.getTime() > Date.now() && end > start))
        fail(400, 'Choose a future appointment with an end after its start.');
      await db.query('SELECT id FROM portal.properties WHERE id=$1 FOR UPDATE', [r.property_id]);
      const conflict = await one(
        db,
        `SELECT v.id FROM portal.appointments v JOIN portal.requests t ON t.id=v.request_id
        WHERE t.property_id=$1 AND t.id<>$2 AND v.active AND v.starts<$4 AND v.ends>$3 LIMIT 1`,
        [r.property_id, id, start, end],
      );
      if (conflict) fail(409, 'Another appointment overlaps at this property.');
      if(phase2 && await one(db,'SELECT id FROM portal.appointments WHERE request_id=$1 AND active',[id]))await lifecycleEvent(db,user,id,'appointment_rescheduled',{reason:note('reason',1000)});
      await db.query('UPDATE portal.appointments SET active=false WHERE request_id=$1 AND active', [
        id,
      ]);
      await db.query(
        'INSERT INTO portal.appointments(request_id,title,starts,ends,instructions) VALUES($1,$2,$3,$4,$5)',
        [
          id,
          note('title', 150),
          start,
          end,
          field(form.get('details') ?? '', 'Instructions', 500, false),
        ],
      );
      await notify(db, id, 'appointment_confirmed', r.owner_id);
      break;
    }
    case 'cancel-visit':
      if (role !== 'admin' || !r.can_schedule) missing();
      if(phase2)await lifecycleEvent(db,user,id,'appointment_cancelled',{reason:note('reason',1000)});
      if (
        !(
          await db.query(
            'UPDATE portal.appointments SET active=false,updated=now() WHERE request_id=$1 AND active',
            [id],
          )
        ).rowCount
      )
        missing();
      await notify(db, id, 'status_changed', r.owner_id);
      break;
    case 'availability': {
      if (role !== r.source || !uuid(form.get('visit'))) missing();
      const response = choice(
        form.get('response'),
        ['Available', 'Request a change', 'Discuss access'],
        'availability',
      );
      if (
        !(
          await db.query(
            'UPDATE portal.appointments SET response=$3,response_note=$4,updated=now() WHERE id=$1 AND request_id=$2 AND active AND ends>now()',
            [
              form.get('visit'),
              id,
              response,
              field(form.get('details') ?? '', 'Details', 500, false),
            ],
          )
        ).rowCount
      )
        missing();
      await notifyStaff(db, r, 'appointment_response');
      break;
    }
    case 'document': {
      if (role !== 'admin' || !r.can_issue) missing();
      const recipient = form.get('recipient');
      if (
        recipient !== r.owner_id &&
        !(await eligibleClients(db, r)).some((c) => c.id === recipient)
      )
        missing();
      const issued = await one(db,
        'INSERT INTO portal.documents(request_id,title,body,issued_by,recipient) VALUES($1,$2,$3,$4,$5) RETURNING id',
        [id, note('title', 150), note('contents', 12000), user.id, recipient],
      );
      if(phase2 && form.get('outcome')==='yes'){await db.query('INSERT INTO foundation.outcome_reports(document_id,request_id,recorded_by) VALUES($1,$2,$3)',[issued.id,id,user.id]);await lifecycleEvent(db,user,id,'outcome_report_issued',{document:issued.id});}
      await notify(db, id, 'document_issued', recipient);
      break;
    }
    default:
      missing();
  }
  await touch(db, id);
  await audit(db, user.id, action, id);
  return id;
}
export async function attach(db, user, role, id, form, storage) {
  const r = await ticket(db, user, role, id, true);
  if (!open(r) || (role === 'tenant' && !r.tenancy_active) || (role !== 'tenant' && !r.can_manage))
    missing();
  if (!storage) fail(503, 'Evidence storage is unavailable.');
  const file = form.get('file'),
    count = await one(db, 'SELECT count(*)::int AS n FROM portal.attachments WHERE request_id=$1', [
      id,
    ]);
  if (count.n >= 10) fail(409, 'This request already has ten attachments.');
  if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024)
    fail(400, 'Choose one PDF, JPEG or PNG up to 10 MB.');
  const bytes = Buffer.from(await file.arrayBuffer()),
    mime = attachmentType(bytes),
    aid = randomUUID();
  const ref = await storage.put({ ticketId: id, attachmentId: aid, mime, bytes });
  const filename =
    file.name
      .split(/[/\\]/)
      .pop()
      .replace(/[\x00-\x1f\x7f]/g, '')
      .slice(0, 150) || 'attachment';
  await db.query(
    'INSERT INTO portal.attachments(id,request_id,uploader,audience,filename,object_ref) VALUES($1,$2,$3,$4,$5,$6)',
    [aid, id, user.id, role === 'admin' ? 'staff' : role, filename, ref],
  );
  await db.query(
    "INSERT INTO portal.outbox(request_id,kind,event,attachment_id) VALUES($1,'scan','attachment_uploaded',$2)",
    [id, aid],
  );
  await audit(db, user.id, 'attachment_uploaded', id);
  return id;
}

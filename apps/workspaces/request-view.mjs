import { priorities, teams, transitions } from '../tenant-portal/domain.mjs';
import { reportRequired } from './admin-lifecycle.mjs';
import {
  esc,
  money,
  date,
  status,
  form,
  panel,
  rowsView,
  empty,
  textField,
  select,
  link,
  shell,
} from './views.mjs';

export function requestView(ctx, r, data, evidenceEnabled, operationalPanel = '') {
  const { role, user } = ctx,
    base = '/' + role + '/requests/' + r.id,
    staff = role === 'admin',
    manageable = staff && r.can_manage;
  const open = !['Closed', 'Resolved'].includes(r.status),
    writable = staff ? r.can_manage : role === 'tenant' ? r.tenancy_active : r.can_manage;
  const f = (action, controls, label, fields = {}) =>
    form(user, base + '/' + action, controls, label, { revision: r.revision, fields });
  const entry = (label, value) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>';
  let body = panel(
    r.ref,
    '<p>' +
      status(r.status) +
      '</p><dl class="facts">' +
      [
        ['Property', r.property],
        ['Type', r.category],
        ['Subtype', r.subtype],
        ['Priority', r.priority],
        ['Responsible team', r.team],
        ['Updated', date(r.updated)],
      ]
        .filter((x) => x[1])
        .map(([l, v]) => '<div>' + entry(l, v) + '</div>')
        .join('') +
      '</dl>',
  );
  const messages = data.messages
    .map(
      (m) =>
        '<article class="message' +
        (m.audience === 'staff' ? ' note' : '') +
        '"><div class="message-head"><strong>' +
        esc(m.author_name) +
        '</strong><span>' +
        esc(date(m.created)) +
        (staff
          ? ' · ' + esc(m.audience === 'staff' ? 'Staff only' : m.audience + ' conversation')
          : '') +
        '</span></div><p>' +
        esc(m.body) +
        '</p></article>',
    )
    .join('');
  const audiences = staff
    ? select('audience', 'Visible to', [
        [r.source, r.source === 'tenant' ? 'Tenant and staff' : 'Client and staff'],
        ...(r.source === 'tenant' && r.shared_client ? [['client', 'Client and staff']] : []),
        ['staff', 'Staff only'],
      ])
    : '';
  body += panel(
    'Conversation',
    '<div class="thread">' +
      (messages || empty('No messages have been shared.')) +
      '</div>' +
      (open && writable
        ? f(
            'reply',
            audiences + textField('message', 'Message', { type: 'textarea', max: 2000 }),
            'Send message',
          )
        : ''),
  );
  if (manageable) {
    if(ctx.phase2 && reportRequired(r))body+=panel('Outcome report required','<p>An issued outcome report is required before this request can be resolved or closed.</p>');
    body += panel(
      'Ticket management',
      f(
        'triage',
        select('status', 'Status', [r.status, ...transitions[r.status]], r.status) +
          select('priority', 'Priority', priorities, r.priority) +
          select('team', 'Responsible team', teams, r.team),
        'Save changes',
      ) +
        (open && !r.shared_client && !r.sensitive
          ? f(
              'share',
              '<p>Property clients will see the request subject, status and appointments. Messages and documents have separate audiences.</p>',
              'Share request with property clients',
            )
          : '') +
        (open && r.priority === 'Urgent' && !r.urgent_ack
          ? f(
              'acknowledge',
              textField('details', 'Urgent response details', { max: 500 }),
              'Acknowledge urgent request',
            )
          : ''),
    );
  }
  if (r.urgent_ack)
    body += panel(
      'Urgent response',
      staff || role === r.source ? esc(r.urgent_ack) : 'Acknowledged by ProInspect.',
    );
  if (r.resolution_feedback === 'Confirm' && r.status === 'Resolved')
    body += panel(
      'Resolution confirmed',
      '<p>The response is with the support team for closure.</p>',
    );
  if (role === r.source && writable && r.status === 'Resolved')
    body += panel(
      'Resolution',
      f(
        'resolution',
        select(
          'decision',
          'Your response',
          r.resolution_feedback === 'Confirm' ? ['Reopen'] : ['Confirm', 'Reopen'],
        ) +
          textField('details', 'Reason for reopening', {
            type: 'textarea',
            required: false,
            max: 1000,
          }),
        'Send response',
      ),
    );
  let quoteBody = '';
  for (const a of data.decisions) {
    quoteBody +=
      '<article><strong>' +
      esc(a.description) +
      '</strong><p>' +
      esc(money(a.amount_cents)) +
      ' · ' +
      status(a.status) +
      '</p>';
    if (a.decision_note) quoteBody += '<p>' + esc(a.decision_note) + '</p>';
    if (
      role === 'client' &&
      open &&
      a.can_approve &&
      a.status === 'Pending' &&
      Number(a.approval_limit_cents) >= Number(a.amount_cents) &&
      a.issued_by !== user.id
    )
      quoteBody += f(
        'decision',
        select('decision', 'Quotation decision', ['Approved', 'Declined']) +
          textField('details', 'Decision note (required when declining)', {
            type: 'textarea',
            max: 1000,
            required: false,
          }),
        'Record decision',
        { approval: a.id },
      );
    if(ctx.phase2 && manageable && open && a.status==='Pending')quoteBody+=f('withdraw-quote',textField('reason','Withdrawal reason',{max:1000}),'Withdraw pending quotation',{approval:a.id});
    if (a.work_id) {
      quoteBody += '<p>Work order · ' + esc(a.work_status) + '</p>';
      const states = {
        Ready: ['In progress', 'Cancelled'],
        'In progress': ['Completed', 'Cancelled'],
      }[a.work_status];
      if (manageable && open && states)
        quoteBody += f('work', select('status', 'Work order status', states)+(ctx.phase2?textField('reason','Reason (required for cancellation)',{required:false,max:1000}):''), 'Update work order', {
          work: a.work_id,
        });
    }
    quoteBody += '</article>';
  }
  const approvers = data.clients.filter((p) => p.can_approve && p.id !== user.id);
  const revisable=data.decisions.filter(a=>['Declined','Withdrawn'].includes(a.status)||a.work_status==='Cancelled');
  const blocked=data.decisions.some(a=>a.status==='Pending'||['Ready','In progress'].includes(a.work_status));
  if (manageable && open && approvers.length && (!ctx.phase2 || (!blocked && (!data.decisions.length||revisable.length))))
    quoteBody +=
      '<details><summary>Issue a quotation</summary>' +
      f(
        'quote',
        select(
          'recipient',
          'Client approver',
          approvers.map((p) => [p.id, p.label]),
        ) +
          textField('description', 'Scope of work', { type: 'textarea', max: 2000 }) +
          textField('amount', 'Quotation amount (AUD)', { max: 12 })+(ctx.phase2&&data.decisions.length?select('previous','Previous quotation',revisable.map(a=>[a.id,a.description]))+textField('reason','Revision reason',{max:1000}):''),
        'Issue quotation',
      ) +
      '</details>';
  if (quoteBody)
    body += '<div id="approvals">' + panel('Quotations and work orders', quoteBody) + '</div>';
  let visits = rowsView(
    data.visits,
    'No appointment has been scheduled.',
    (v) =>
      '<div><strong>' +
      esc(v.title) +
      '</strong><small>' +
      esc(date(v.starts) + ' – ' + date(v.ends) + ' Perth') +
      '</small><p>' +
      esc(v.instructions) +
      '</p>' +
      status(v.active ? 'Confirmed' : 'Cancelled') +
      (v.response && (staff || role === r.source)
        ? '<p>' + esc(v.response) + ' · ' + esc(v.response_note) + '</p>'
        : '') +
      (v.active && new Date(v.ends) > new Date() && role === r.source && writable
        ? f(
            'availability',
            select('response', 'Availability', [
              'Available',
              'Request a change',
              'Discuss access',
            ]) + textField('details', 'Additional details', { max: 500, required: false }),
            'Send availability',
            { visit: v.id },
          )
        : '') +
      '</div>',
  );
  if (staff && r.can_schedule && open) {
    visits +=
      '<details><summary>Schedule or reschedule</summary>' +
      f(
        'schedule',
        textField('title', 'Appointment title') +
          textField('starts', 'Starts (Perth time)', { type: 'datetime-local' }) +
          textField('ends', 'Ends (Perth time)', { type: 'datetime-local' }) +
          textField('details', 'Access instructions', { required: false, max: 500 })+(ctx.phase2&&data.visits.some(v=>v.active)?textField('reason','Rescheduling reason',{max:1000}):''),
        'Confirm appointment',
      ) +
      '</details>';
    if (data.visits.some((v) => v.active))
      visits += f('cancel-visit', ctx.phase2?textField('reason','Cancellation reason',{max:1000}):'', 'Cancel confirmed appointment');
  }
  body += '<div id="appointments">' + panel('Appointments', visits) + '</div>';
  if (data.files.length || (evidenceEnabled && open && writable))
    body += panel(
      'Evidence',
      rowsView(
        data.files,
        'No files attached.',
        (a) =>
          '<div>' +
          (a.state === 'released' ? link(base + '/files/' + a.id, a.filename) : esc(a.filename)) +
          '</div>' +
          status(a.state),
      ) +
        (evidenceEnabled && open && writable
          ? form(
              user,
              base + '/attachments',
              '<label class="field">PDF, JPEG or PNG up to 10 MB<input type="file" name="file" accept="application/pdf,image/jpeg,image/png" required></label>',
              'Upload for scanning',
              { multipart: true },
            )
          : ''),
    );
  if (staff && r.can_issue) {
    const recipients = [
      [r.owner_id, 'Request owner'],
      ...data.clients.filter((p) => p.id !== r.owner_id).map((p) => [p.id, p.label]),
    ];
    body += panel(
      'Issue a document',
      f(
        'document',
        select('recipient', 'Recipient', recipients) +
          textField('title', 'Document title') +
          textField('contents', 'Document text', { type: 'textarea', max: 12000 })+(ctx.phase2?select('outcome','Document classification',[['no','General document'],['yes','Outcome report']]):''),
        'Issue document',
      ),
    );
  }
  return shell(ctx, r.subject, operationalPanel + body);
}

import { changeProposal, proposalActions } from './proposals.mjs';
import { randomUUID } from 'node:crypto';
import {
  VERSION,
  getFlow,
  validateStep,
  mergeStep,
  validateApplication,
  engagementKind,
} from '../onboarding/public/workflows.mjs';
import { field } from '../tenant-portal/domain.mjs';
import { propertiesFor, intakeRole } from './access.mjs';
import { one, rows, fail, missing, uuid, audit } from './db.mjs';

export const assetsFor = async (db, user) =>
  (await propertiesFor(db, user, 'client')).map((p) => ({
    id: p.id,
    label: p.label,
    sector: p.sector,
    profile: {},
  }));
export async function applications(db, user, staff = false) {
  if (staff) {
    const g = await intakeRole(db, user);
    if (!g.can_assess && !g.can_approve) missing();
  }
  return rows(
    db,
    `SELECT id,sector,status,revision,updated_at FROM onboarding.applications
    WHERE ${staff ? "status<>'draft' AND applicant_subject<>$1" : 'applicant_subject=$1'} ORDER BY updated_at DESC`,
    [user.id],
  );
}
export async function application(db, user, id, { staff = false, lock = false } = {}) {
  if (!uuid(id)) missing();
  if (staff) {
    const g = await intakeRole(db, user);
    if (!g.can_assess && !g.can_approve) missing();
  }
  const app =
    (await one(
      db,
      `SELECT * FROM onboarding.applications WHERE id=$1 AND
    ${staff ? "applicant_subject<>$2 AND status<>'draft'" : 'applicant_subject=$2'} ${lock ? 'FOR UPDATE' : ''}`,
      [id, user.id],
    )) ?? missing();
  const data = await one(
    db,
    "SELECT response FROM onboarding.step_responses WHERE application_id=$1 AND step_id='current'",
    [id],
  );
  const questions = await rows(
    db,
    'SELECT id,question,answer FROM onboarding.information_requests WHERE application_id=$1 ORDER BY created_at,id',
    [id],
  );
  return { ...app, revision: Number(app.revision), answers: data?.response ?? {}, questions };
}
async function event(db, u, a, type, to = a.status) {
  const v = await one(
    db,
    'UPDATE onboarding.applications SET status=$2,revision=revision+1,updated_at=now() WHERE id=$1 RETURNING revision',
    [a.id, to],
  );
  const id = randomUUID();
  await db.query(
    'INSERT INTO onboarding.events(id,application_id,actor_subject,revision,event_type,from_status,to_status,correlation_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
    [id, a.id, u.id, v.revision, type, a.status, to, randomUUID()],
  );
  if (
    [
      'submitted',
      'respond',
      'review',
      'draft-proposal',
      'accept-proposal',
      'decline-proposal',
    ].includes(type)
  ) {
    await db.query(
      `INSERT INTO portal.outbox(kind,event,recipient) SELECT 'email','onboarding_update',s.account_id FROM portal.intake_staff s
      WHERE (s.can_assess OR s.can_approve) AND s.account_id<>$1`,
      [u.id],
    );
  } else if (
    ['question', 'complete', 'decline', 'issue-proposal', 'recall-proposal'].includes(type)
  ) {
    await db.query(
      "INSERT INTO portal.outbox(kind,event,recipient) VALUES('email','onboarding_update',$1)",
      [a.applicant_subject],
    );
  }
  await db.query('INSERT INTO onboarding.outbox(event_id,topic,payload) VALUES($1,$2,$3)', [
    id,
    'onboarding.' + type,
    { applicationId: a.id, revision: Number(v.revision) },
  ]);
}
export async function startApplication(db, u, sector) {
  if (!getFlow(sector)) fail(400, 'Choose a service category.');
  const a = await one(
    db,
    "INSERT INTO onboarding.applications(id,applicant_subject,sector,workflow_id,workflow_version,status) VALUES($1,$2,$3,$3,$4,'draft') RETURNING id",
    [randomUUID(), u.id, sector, VERSION],
  );
  await audit(db, u.id, 'application_started', a.id);
  return a;
}
export async function saveApplication(db, u, id, step, body) {
  const a = await application(db, u, id, { lock: true });
  if (a.revision !== body.revision || a.status !== 'draft')
    fail(409, 'This application has changed. Reload before saving.');
  const assets = await assetsFor(db, u);
  if (step === 'submit') {
    if (Object.keys(validateApplication(a.sector, a.answers, true, assets)).length)
      fail(422, 'Complete every required section before submitting.');
    await db.query(
      'INSERT INTO onboarding.submission_snapshots(application_id,revision,workflow_version,response) VALUES($1,$2,$3,$4)',
      [id, a.revision, VERSION, a.answers],
    );
    await event(db, u, a, 'submitted', 'submitted');
  } else {
    const checked = validateStep(
      a.sector,
      step,
      a.answers,
      body.values,
      true,
      body.partial === true,
      assets,
    );
    if (Object.keys(checked.errors).length) fail(422, 'Check the values for this section.');
    const answers = mergeStep(a.sector, step, a.answers, checked.values, true, assets);
    await db.query(
      `INSERT INTO onboarding.step_responses(application_id,step_id,response,workflow_version,revision) VALUES($1,'current',$2,$3,$4)
      ON CONFLICT(application_id,step_id) DO UPDATE SET response=excluded.response,revision=excluded.revision,updated_at=now()`,
      [id, answers, VERSION, a.revision + 1],
    );
    await event(db, u, a, 'draft_saved');
  }
  return { applicationId: id };
}
export async function assess(db, u, id, action, f, staff) {
  const a = await application(db, u, id, { staff, lock: true }),
    g = staff ? await intakeRole(db, u) : {};
  if (String(a.revision) !== f.get('revision'))
    fail(409, 'Reload the application to view the latest revision.');
  if (staff && a.applicant_subject === u.id) missing();
  if (proposalActions.includes(action)) {
    const next = await changeProposal(db, u, a, action, f, staff, g);
    await event(db, u, a, action, next);
    return id;
  }
  if (staff && action !== 'complete' && !g.can_assess) missing();
  let next;
  if (
    action === 'withdraw' &&
    !staff &&
    ['draft', 'submitted', 'under_assessment', 'information_required'].includes(a.status)
  )
    next = 'withdrawn';
  if (action === 'respond' && !staff && a.status === 'information_required') {
    if (!uuid(f.get('question'))) missing();
    const response = await db.query(
      'UPDATE onboarding.information_requests SET answer=$3,answered_at=now() WHERE application_id=$1 AND id=$2 AND answer IS NULL',
      [id, f.get('question'), field(f.get('answer'), 'Answer', 2000)],
    );
    if (!response.rowCount) missing();
    next = 'under_assessment';
  }
  if (action === 'claim' && staff && a.status === 'submitted') {
    await db.query('UPDATE onboarding.applications SET assignee_subject=$2 WHERE id=$1', [
      id,
      u.id,
    ]);
    next = 'under_assessment';
  }
  if (staff && a.status === 'under_assessment' && a.assignee_subject === u.id) {
    if (action === 'question') {
      await db.query(
        'UPDATE onboarding.applications SET authority_verified=false,evidence_verified=false WHERE id=$1',
        [id],
      );
      await db.query(
        'INSERT INTO onboarding.information_requests(id,application_id,requested_by,question) VALUES($1,$2,$3,$4)',
        [randomUUID(), id, u.id, field(f.get('question'), 'Question', 2000)],
      );
      next = 'information_required';
    }
    if (action === 'review' || action === 'decline') {
      const decision = action === 'review' ? 'recommend_approve' : 'decline';
      await db.query(
        'INSERT INTO onboarding.reviews(id,application_id,revision,reviewer_subject,decision,reason) VALUES($1,$2,$3,$4,$5,$6)',
        [
          randomUUID(),
          id,
          a.revision,
          u.id,
          decision,
          field(f.get('reason'), 'Assessment evidence and reasons', 2000),
        ],
      );
      if (action === 'review') {
        if (f.get('verified') !== 'yes') fail(400, 'Confirm the authority and evidence checks.');
        await db.query(
          'UPDATE onboarding.applications SET authority_verified=true,evidence_verified=true WHERE id=$1',
          [id],
        );
      }
      next = action === 'review' ? 'under_assessment' : 'declined';
    }
  }
  if (
    action === 'complete' &&
    staff &&
    g.can_approve &&
    a.status === 'under_assessment' &&
    a.assignee_subject !== u.id &&
    a.authority_verified &&
    a.evidence_verified
  ) {
    if (
      !(await one(
        db,
        "SELECT id FROM onboarding.reviews WHERE application_id=$1 AND reviewer_subject=$2 AND decision='recommend_approve'",
        [id, a.assignee_subject],
      ))
    )
      missing();
    if (
      await one(
        db,
        "SELECT id FROM onboarding.proposals WHERE application_id=$1 AND status IN ('draft','issued','accepted')",
        [id],
      )
    )
      fail(409, 'Complete the current service proposal first.');
    const registration = engagementKind(a.sector, a.answers) === 'registration';
    if (registration) {
      // An address claim never links an existing property. An approver must already manage the identified property.
      const selections = f.getAll('property');
      if (
        selections.length !== (a.answers.propertyCount ?? 1) ||
        new Set(selections).size !== selections.length ||
        selections.some((id) => !uuid(id)) ||
        (a.answers.assetSource === 'existing' && selections[0] !== a.answers.assetRef)
      )
        fail(400, 'Match each submitted property to a different verified property record.');
      const allowed = await propertiesFor(db, u, 'admin');
      for (const pid of selections) {
        if (!allowed.some((p) => p.id === pid && p.can_manage && p.sector === a.sector)) missing();
        await db.query(
          "INSERT INTO portal.property_access(account_id,property_id,role,can_manage) VALUES($1,$2,'client',true) ON CONFLICT DO NOTHING",
          [a.applicant_subject, pid],
        );
        await db.query(
          "INSERT INTO onboarding.application_links(id,application_id,domain,authoritative_ref) VALUES($1,$2,'property',$3)",
          [randomUUID(), id, pid],
        );
      }
    }
    await db.query(
      "INSERT INTO onboarding.reviews(id,application_id,revision,reviewer_subject,independent_approver_subject,decision) VALUES($1,$2,$3,$4,$5,'approve')",
      [randomUUID(), id, a.revision, a.assignee_subject, u.id],
    );
    next = registration ? 'activated' : 'discovery_complete';
  }
  if (!next) fail(409, 'This action is unavailable at the current stage.');
  await event(db, u, a, action, next);
  return id;
}

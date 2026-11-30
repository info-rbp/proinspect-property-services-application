import { randomUUID } from 'node:crypto';
import { field } from '../tenant-portal/domain.mjs';
import { assertCents } from '../../packages/finance/payment-policy.ts';
import { rows, one, digest, uuid, fail, missing } from './db.mjs';
import { form, select, textField, esc, panel, status, money, date } from './views.mjs';

export async function proposalDetails(db, app, staff) {
  const proposal = await one(
    db,
    `SELECT p.*,t.title AS terms_title,t.terms FROM onboarding.proposals p
    JOIN portal.agreement_versions t ON t.version=p.terms_version
    WHERE p.application_id=$1 AND ($2 OR p.issuer_subject IS NOT NULL) ORDER BY p.version DESC LIMIT 1`,
    [app.id, staff],
  );
  const catalogue =
    staff && app.status === 'under_assessment'
      ? await rows(
          db,
          'SELECT id,title,version FROM portal.quote_catalogue WHERE sector=$1 AND active ORDER BY title,version',
          [app.sector],
        )
      : [];
  return { proposal, catalogue };
}
export const proposalActions = [
  'draft-proposal',
  'issue-proposal',
  'accept-proposal',
  'decline-proposal',
  'recall-proposal',
];
export async function changeProposal(db, user, app, action, data, staff, grant) {
  if (action === 'draft-proposal') {
    if (
      !staff ||
      !grant.can_assess ||
      app.assignee_subject !== user.id ||
      app.status !== 'under_assessment' ||
      !app.authority_verified ||
      !app.evidence_verified
    )
      missing();
    if (!uuid(data.get('item'))) fail(400, 'Choose an available service.');
    const item =
      (await one(
        db,
        `SELECT q.*,a.terms FROM portal.quote_catalogue q JOIN portal.agreement_versions a ON a.version=q.terms_version
      WHERE q.id=$1 AND q.sector=$2 AND q.active FOR SHARE OF q`,
        [data.get('item'), app.sector],
      )) ?? missing();
    const qty = Number(data.get('quantity'));
    if (!Number.isInteger(qty) || qty < 1 || qty > 100)
      fail(400, 'Quantity must be from 1 to 100.');
    const ex = item.unit_ex_gst_cents * qty,
      gst = item.unit_gst_cents * qty;
    try {
      assertCents(ex + gst);
    } catch {
      fail(400, 'This quotation exceeds the supported amount.');
    }
    const current = await one(
      db,
      'SELECT COALESCE(max(version),0)+1 AS version FROM onboarding.proposals WHERE application_id=$1',
      [app.id],
    );
    // Snapshot everything the applicant will accept. Later catalogue updates cannot change an issued offer.
    const scope = {
      title: item.title,
      description: field(data.get('scope'), 'Scope of work', 2000),
      item: item.id,
      serviceCode: item.service_code,
      quantity: qty,
      termsHash: digest(item.terms),
      version: current.version,
    };
    const expires = new Date(Date.now() + 30 * 86400000),
      id = randomUUID();
    const hash = digest(
      JSON.stringify([
        app.id,
        id,
        item.version,
        item.terms_version,
        ex,
        gst,
        expires.toISOString(),
        scope,
      ]),
    );
    await db.query(
      "UPDATE onboarding.proposals SET status='superseded' WHERE application_id=$1 AND status='draft'",
      [app.id],
    );
    await db.query(
      `INSERT INTO onboarding.proposals(id,application_id,version,author_subject,catalogue_version,terms_version,content_hash,scope,currency,ex_gst_cents,gst_cents,payment_required,status,expires_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'AUD',$9,$10,$11,'draft',$12)`,
      [
        id,
        app.id,
        current.version,
        user.id,
        item.version,
        item.terms_version,
        hash,
        scope,
        ex,
        gst,
        ex + gst > 0,
        expires,
      ],
    );
    await db.query(
      'INSERT INTO onboarding.proposal_items(id,proposal_id,service_code,quantity,unit_ex_gst_cents,scope) VALUES($1,$2,$3,$4,$5,$6)',
      [
        randomUUID(),
        id,
        item.service_code,
        qty,
        item.unit_ex_gst_cents,
        { unitGstCents: item.unit_gst_cents },
      ],
    );
    return 'under_assessment';
  }
  if (!uuid(data.get('proposal'))) missing();
  const p =
    (await one(
      db,
      'SELECT p.*,t.terms FROM onboarding.proposals p JOIN portal.agreement_versions t ON t.version=p.terms_version WHERE p.id=$1 AND p.application_id=$2 FOR UPDATE OF p',
      [data.get('proposal'), app.id],
    )) ?? missing();
  if (data.get('hash') !== p.content_hash || p.scope.termsHash !== digest(p.terms))
    fail(409, 'Reload the current proposal and terms.');
  if (action === 'issue-proposal') {
    if (
      !staff ||
      !grant.can_approve ||
      p.author_subject === user.id ||
      p.status !== 'draft' ||
      app.status !== 'under_assessment' ||
      !app.authority_verified ||
      !app.evidence_verified
    )
      missing();
    if (new Date(p.expires_at) <= new Date()) fail(409, 'Prepare a new proposal before issuing.');
    await db.query(
      "UPDATE onboarding.proposals SET status='issued',issuer_subject=$2 WHERE id=$1",
      [p.id, user.id],
    );
    return 'proposal_issued';
  }
  if (action === 'recall-proposal') {
    if (
      !staff ||
      !grant.can_assess ||
      app.assignee_subject !== user.id ||
      p.status !== 'issued' ||
      app.status !== 'proposal_issued'
    )
      missing();
    await db.query("UPDATE onboarding.proposals SET status='superseded' WHERE id=$1", [p.id]);
    return 'under_assessment';
  }
  if (
    staff ||
    app.applicant_subject !== user.id ||
    p.status !== 'issued' ||
    app.status !== 'proposal_issued'
  )
    missing();
  if (action === 'decline-proposal') {
    await db.query("UPDATE onboarding.proposals SET status='declined' WHERE id=$1", [p.id]);
    return 'under_assessment';
  }
  if (action !== 'accept-proposal' || data.get('accept') !== 'yes')
    fail(400, 'Read and accept the proposal and terms to proceed.');
  if (new Date(p.expires_at) <= new Date())
    fail(409, 'This proposal has expired. Request a revised proposal.');
  await db.query("UPDATE onboarding.proposals SET status='accepted' WHERE id=$1", [p.id]);
  await db.query(
    'INSERT INTO onboarding.agreement_receipts(id,application_id,proposal_id,accepted_by,legal_document_ref,document_version,content_hash) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [randomUUID(), app.id, p.id, user.id, p.scope.termsHash, p.terms_version, p.content_hash],
  );
  if (p.payment_required) {
    await db.query(
      "INSERT INTO onboarding.payment_requirements(id,application_id,proposal_id,amount_cents,currency,status) VALUES($1,$2,$3,$4,'AUD','pending')",
      [randomUUID(), app.id, p.id, p.total_cents],
    );
    return 'awaiting_payment';
  }
  return 'approved';
}
export function proposalView(ctx, a, base, { proposal: p, catalogue }) {
  const staff = ctx.role === 'admin',
    g = ctx.intake ?? {},
    u = ctx.user;
  const act = (action, fields, label, values = {}) =>
    form(u, base + '/' + action, fields, label, { revision: a.revision, fields: values });
  let body = '';
  if (
    staff &&
    catalogue.length &&
    g.can_assess &&
    u.id === a.assignee_subject &&
    a.authority_verified &&
    a.evidence_verified &&
    a.status === 'under_assessment'
  ) {
    body +=
      '<details><summary>Prepare a service proposal</summary>' +
      act(
        'draft-proposal',
        select(
          'item',
          'Published service',
          catalogue.map((c) => [c.id, c.title + ' · ' + c.version]),
        ) +
          textField('quantity', 'Quantity (1–100)', { type: 'number' }) +
          textField('scope', 'Scope of work', { type: 'textarea', max: 2000 }),
        'Save proposal',
      ) +
      '</details>';
  }
  if (p) {
    const v = { proposal: p.id, hash: p.content_hash };
    body +=
      '<h3>' +
      esc(p.scope.title) +
      '</h3><p>' +
      status(p.status) +
      ' · Version ' +
      esc(p.version) +
      '</p><p class="preserve">' +
      esc(p.scope.description) +
      '</p>' +
      '<dl class="summary"><dt>Quantity</dt><dd>' +
      esc(p.scope.quantity) +
      '</dd><dt>Excluding GST</dt><dd>' +
      money(p.ex_gst_cents) +
      '</dd><dt>GST</dt><dd>' +
      money(p.gst_cents) +
      '</dd><dt>Total AUD</dt><dd>' +
      money(p.total_cents) +
      '</dd><dt>Expires</dt><dd>' +
      esc(date(p.expires_at)) +
      ' Perth</dd></dl>' +
      '<details><summary>' +
      esc(p.terms_title + ' · ' + p.terms_version) +
      '</summary><p class="preserve">' +
      esc(p.terms) +
      '</p></details>';
    if (
      staff &&
      p.status === 'draft' &&
      g.can_approve &&
      u.id !== p.author_subject &&
      a.status === 'under_assessment'
    )
      body += act('issue-proposal', '', 'Issue reviewed proposal', v);
    if (staff && p.status === 'issued' && g.can_assess && a.assignee_subject === u.id)
      body += act('recall-proposal', '', 'Recall for revision', v);
    if (!staff && p.status === 'issued' && a.status === 'proposal_issued') {
      if (new Date(p.expires_at) > new Date())
        body += act(
          'accept-proposal',
          '<label class="check"><input type="checkbox" name="accept" value="yes" required> I accept this version of the scope, price and agreement terms.</label>',
          'Accept proposal',
          v,
        );
      body += act('decline-proposal', '', 'Return proposal for review', v);
    }
    if (!staff && a.status === 'awaiting_payment')
      body += '<p>ProInspect has recorded your acceptance. Payment arrangements are pending.</p>';
  }
  return body ? panel('Service proposal', body) : '';
}

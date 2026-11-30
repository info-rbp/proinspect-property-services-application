// Explicit role rehearsal for an isolated database only. No role or grants on a hosted database.
const safe = value => {
  if(!/^p1_(web|worker)_[a-f0-9]{12}$/.test(value))throw Error('Invalid rehearsal role');
  return '"'+value+'"';
};
export async function installRoleContract(db,web,worker) {
  const w=safe(web),j=safe(worker);
  const grant=async(role,privileges,tables)=>db.query('GRANT '+privileges+' ON '+tables.join(', ')+' TO '+role);
  await db.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await db.query('GRANT USAGE ON SCHEMA portal,onboarding,foundation TO '+w);
  await db.query('GRANT USAGE ON SCHEMA portal TO '+j);
  await grant(w,'SELECT', ['portal.accounts','portal.logins','portal.sessions','portal.properties','portal.property_access','portal.intake_staff','portal.tenancies','portal.tenancy_members','portal.notices','portal.invitations','portal.requests','portal.messages','portal.approvals','portal.work_orders','portal.appointments','portal.documents','portal.invoices','portal.agreement_versions','portal.quote_catalogue','portal.stripe_invoice_bindings','portal.stripe_events','portal.attachments','portal.outbox','portal.audit','portal.receipts','foundation.organisations','foundation.memberships','foundation.access_administrators','foundation.access_scopes','foundation.staff_invitations']);
  await db.query('GRANT SELECT ON ALL TABLES IN SCHEMA onboarding TO '+w);
  await grant(w,'INSERT, UPDATE', ['portal.accounts','portal.properties','portal.property_access','portal.intake_staff','portal.tenancy_members','portal.invitations','portal.requests','portal.approvals','portal.work_orders','portal.appointments','portal.invoices','portal.receipts','foundation.memberships','foundation.staff_invitations']);
  await grant(w,'INSERT', ['portal.logins','portal.sessions','portal.tenancies','portal.notices','portal.messages','portal.documents','portal.attachments','portal.outbox','portal.audit','portal.stripe_events','foundation.history','onboarding.submission_snapshots','onboarding.reviews','onboarding.events','onboarding.outbox','onboarding.proposal_items','onboarding.agreement_receipts','onboarding.payment_requirements','onboarding.application_links']);
  await grant(w,'INSERT, UPDATE',['onboarding.applications','onboarding.step_responses','onboarding.information_requests','onboarding.proposals']);
  await grant(w,'DELETE',['portal.logins','portal.sessions','portal.property_access']);
  // Row locks on lookup tables require UPDATE on at least one column. Neither privilege allows changing scope, owner or catalogue contents.
  await grant(w,'UPDATE (id)',['foundation.access_scopes']);
  await grant(w,'UPDATE (local_id)',['portal.stripe_invoice_bindings']);
  await db.query('GRANT USAGE ON ALL SEQUENCES IN SCHEMA portal,onboarding,foundation TO '+w);
  await db.query('GRANT EXECUTE ON FUNCTION onboarding.immutable_row(),onboarding.proposal_guard(),foundation.record_change() TO '+w);
  await grant(j,'SELECT',['portal.outbox','portal.attachments']);
  await grant(j,'SELECT (id,verified_email,enabled)',['portal.accounts']);
  await grant(j,'SELECT (id,source,owner_id,tenancy_id,sensitive,shared_client,property_id)',['portal.requests']);
  await grant(j,'SELECT (account_id,tenancy_id,active)',['portal.tenancy_members']);
  await grant(j,'SELECT (account_id,property_id,role,can_sensitive)',['portal.property_access']);
  await grant(j,'UPDATE (state,lease,lease_until,attempts,available_at,result)',['portal.outbox']);
  await grant(j,'UPDATE (state)',['portal.attachments']);
}

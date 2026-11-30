// Explicit role rehearsal for a uniquely named disposable loopback database.
// This contract is not installed by production migrations.
const safe = value => {
  if(!/^p1_(web|worker)_[a-f0-9]{12}$/.test(value))throw Error('Invalid rehearsal role');
  return '"'+value+'"';
};
export async function installRoleContract(db,web,worker) {
  const {rows:[target]}=await db.query("SELECT current_database() AS name,inet_server_addr()=inet '127.0.0.1' AS local");
  if(!target.local||!/^p1_upgrade_[a-f0-9]{12}$/.test(target.name))throw Error('Role rehearsal requires a disposable loopback database');
  const w=safe(web),j=safe(worker);
  const grant=async(role,privileges,tables)=>db.query('GRANT '+privileges+' ON '+tables.join(', ')+' TO '+role);
  await db.query('REVOKE ALL ON DATABASE "'+target.name+'" FROM PUBLIC');
  await db.query('GRANT CONNECT ON DATABASE "'+target.name+'" TO '+w+','+j);
  await db.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  await db.query('GRANT USAGE ON SCHEMA portal,onboarding,foundation TO '+w);
  await db.query('GRANT USAGE ON SCHEMA portal TO '+j);
  await grant(w,'SELECT', ['portal.accounts','portal.logins','portal.sessions','portal.properties','portal.property_access','portal.intake_staff','portal.tenancies','portal.tenancy_members','portal.notices','portal.invitations','portal.requests','portal.messages','portal.approvals','portal.work_orders','portal.appointments','portal.documents','portal.invoices','portal.agreement_versions','portal.quote_catalogue','portal.stripe_invoice_bindings','portal.stripe_events','portal.attachments','portal.outbox','portal.audit','portal.receipts','foundation.organisations','foundation.memberships','foundation.access_administrators','foundation.access_scopes','foundation.staff_invitations']);
  await grant(w,'SELECT',['onboarding.applications','onboarding.step_responses','onboarding.submission_snapshots','onboarding.reviews','onboarding.events','onboarding.outbox','onboarding.information_requests','onboarding.proposals','onboarding.proposal_items','onboarding.agreement_receipts','onboarding.payment_requirements','onboarding.application_links']);
  await grant(w,'INSERT (issuer,subject,label,verified_email)',['portal.accounts']);
  await grant(w,'INSERT (account_id,can_assess,can_approve)',['portal.intake_staff']);
  await grant(w,'INSERT', ['portal.properties','portal.property_access','portal.tenancy_members','portal.invitations','portal.requests','portal.approvals','portal.work_orders','portal.appointments','portal.invoices','portal.receipts','foundation.memberships','foundation.staff_invitations','portal.logins','portal.sessions','portal.tenancies','portal.notices','portal.messages','portal.documents','portal.attachments','portal.outbox','portal.audit','portal.stripe_events','foundation.history','onboarding.submission_snapshots','onboarding.reviews','onboarding.events','onboarding.outbox','onboarding.proposal_items','onboarding.agreement_receipts','onboarding.payment_requirements','onboarding.application_links','onboarding.applications','onboarding.step_responses','onboarding.information_requests','onboarding.proposals']);
  // Phase 2 development rehearsal: explicit new operational privileges, no worker access.
  await grant(w,'SELECT',['foundation.ticket_controls','foundation.routing_rules','foundation.ticket_views','foundation.ticket_links','foundation.response_templates','foundation.ticket_events']);
  await grant(w,'INSERT',['foundation.ticket_controls','foundation.routing_rules','foundation.ticket_views','foundation.ticket_links','foundation.response_templates','foundation.ticket_events']);
  await grant(w,'UPDATE (assignee,first_response_at,followup_at)',['foundation.ticket_controls']);
  await grant(w,'DELETE',['foundation.ticket_views']);
  await grant(w,'SELECT',['foundation.quotation_revisions','foundation.outcome_reports','foundation.notice_withdrawals','foundation.enquiries','foundation.enquiry_events','foundation.customers','foundation.portfolios','foundation.portfolio_properties','foundation.property_parties','foundation.assets','foundation.occupancies','foundation.enrolments','foundation.obligations','foundation.allocation_refs']);
  await grant(w,'INSERT',['foundation.quotation_revisions','foundation.outcome_reports','foundation.notice_withdrawals','foundation.enquiries','foundation.enquiry_events']);
  await grant(w,'UPDATE (assignee,status,application_id,revision,updated_at)',['foundation.enquiries']);
  await grant(w,'SELECT',['foundation.development_configuration','foundation.configuration_decisions','foundation.exception_reviews']);
  await grant(w,'INSERT',['foundation.development_configuration','foundation.configuration_decisions','foundation.exception_reviews','foundation.delegation_decisions','portal.quote_catalogue']);
  await grant(w,'SELECT',['foundation.delegation_decisions','foundation.ticket_edit_sessions']);
  await grant(w,'INSERT',['foundation.ticket_edit_sessions']);
  await grant(w,'UPDATE (account_id,acquired_at,expires_at)',['foundation.ticket_edit_sessions']);
  await grant(w,'DELETE',['foundation.ticket_edit_sessions']);
  await grant(w,'UPDATE (state,attempts,available_at,lease,lease_until)',['portal.outbox']);
  // Existing notice record can be locked, but never changed.
  await grant(w,'UPDATE (id)',['portal.notices']);
  // Grant only mutable columns used by the existing HTTP handlers.
  for(const [table,columns] of Object.entries({
    'portal.accounts':'label,verified_email,enabled',
    'portal.properties':'contact_channel,after_hours,verified_at',
    'portal.property_access':'can_manage,can_schedule,can_finance,can_issue,can_invite,can_approve,can_sensitive,approval_limit_cents',
    'portal.intake_staff':'can_assess,can_approve',
    'portal.tenancy_members':'active',
    'portal.invitations':'revoked,consumed_by',
    'portal.requests':'status,team,priority,shared_client,sensitive,urgent_ack,resolution_feedback,revision,updated',
    'portal.approvals':'status,decided_by,decided_at,decision_note',
    'portal.work_orders':'status',
    'portal.appointments':'active,response,response_note,updated',
    'portal.invoices':'reference,amount_cents,state,issued_at',
    'portal.receipts':'result',
    'foundation.memberships':'ends,responsibility',
    'foundation.staff_invitations':'revoked_at,used_at',
    'onboarding.applications':'status,revision,updated_at,assignee_subject,authority_verified,evidence_verified',
    'onboarding.step_responses':'response,revision,updated_at',
    'onboarding.information_requests':'answer,answered_at',
    'onboarding.proposals':'status,issuer_subject'
  }))await grant(w,'UPDATE ('+columns+')',[table]);
  await grant(w,'DELETE',['portal.logins','portal.sessions','portal.property_access']);
  // PostgreSQL requires UPDATE on a column for SELECT FOR SHARE/UPDATE.
  // Rehearse lock-only grants with an invoker trigger that denies actual UPDATE statements.
  await db.query(`CREATE FUNCTION foundation.p1_lock_only() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF current_user=TG_ARGV[0] THEN RAISE EXCEPTION 'Lock-only lookup relation' USING ERRCODE='42501'; END IF; RETURN NULL; END; $$`);
  for(const [table,column] of [['portal.notices','id'],['foundation.access_scopes','id'],['portal.tenancies','id'],['portal.quote_catalogue','id'],['portal.stripe_invoice_bindings','local_id']]){
    await grant(w,'UPDATE ('+column+')',[table]);
    await db.query("CREATE TRIGGER p1_lock_only BEFORE UPDATE ON "+table+" FOR EACH STATEMENT EXECUTE FUNCTION foundation.p1_lock_only('"+web+"')");
  }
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

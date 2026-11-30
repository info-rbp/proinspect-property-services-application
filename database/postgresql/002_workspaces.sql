-- Apply after 001_onboarding.sql. This migration creates no users or sample records.
BEGIN;
CREATE SCHEMA portal;
REVOKE ALL ON SCHEMA portal FROM PUBLIC;
CREATE TABLE portal.accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), issuer text NOT NULL, subject text NOT NULL,
 label text NOT NULL, verified_email text, enabled boolean NOT NULL DEFAULT true, UNIQUE(issuer,subject)
);
CREATE TABLE portal.logins (
 state_hash text PRIMARY KEY, browser_hash text NOT NULL, nonce text NOT NULL, verifier text NOT NULL,
 destination text NOT NULL, expires timestamptz NOT NULL
);
CREATE TABLE portal.sessions (
 token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES portal.accounts, csrf text NOT NULL,
 mfa boolean NOT NULL, expires timestamptz NOT NULL
);
CREATE INDEX ON portal.sessions(expires);
CREATE INDEX ON portal.logins(expires);
CREATE TABLE portal.properties (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), canonical_ref text UNIQUE, label text NOT NULL, address text NOT NULL,
 sector text NOT NULL CHECK(sector IN ('residential','commercial','co-living','co-working','construction')),
 manager text, contact_channel text, after_hours text, verified_at timestamptz
);
CREATE TABLE portal.property_access (
 account_id uuid REFERENCES portal.accounts, property_id uuid REFERENCES portal.properties,
 role text CHECK(role IN ('client','admin')), can_manage boolean NOT NULL DEFAULT false,
 can_approve boolean NOT NULL DEFAULT false, approval_limit_cents bigint NOT NULL DEFAULT 0 CHECK(approval_limit_cents>=0),
 can_finance boolean NOT NULL DEFAULT false, can_sensitive boolean NOT NULL DEFAULT false,
 can_schedule boolean NOT NULL DEFAULT false, can_invite boolean NOT NULL DEFAULT false, can_issue boolean NOT NULL DEFAULT false,
 PRIMARY KEY(account_id,property_id,role)
);
CREATE TABLE portal.intake_staff (
 account_id uuid PRIMARY KEY REFERENCES portal.accounts, can_assess boolean NOT NULL DEFAULT false, can_approve boolean NOT NULL DEFAULT false, can_register boolean NOT NULL DEFAULT false
);
CREATE TABLE portal.tenancies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES portal.properties,
 label text NOT NULL, starts date, ends date, active boolean NOT NULL DEFAULT true,
 CHECK(ends IS NULL OR starts IS NULL OR ends>=starts), UNIQUE(id,property_id)
);
CREATE TABLE portal.tenancy_members (
 tenancy_id uuid REFERENCES portal.tenancies, account_id uuid REFERENCES portal.accounts,
 active boolean NOT NULL DEFAULT true, PRIMARY KEY(tenancy_id,account_id)
);
CREATE TABLE portal.notices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenancy_id uuid NOT NULL REFERENCES portal.tenancies, issued_by uuid NOT NULL REFERENCES portal.accounts,
 title text NOT NULL, body text NOT NULL, issued_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE portal.invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_hash text NOT NULL UNIQUE, email text NOT NULL, property_id uuid NOT NULL REFERENCES portal.properties,
 tenancy_id uuid, role text NOT NULL CHECK(role IN ('client','tenant')), issuer uuid NOT NULL REFERENCES portal.accounts, expires timestamptz NOT NULL,
 consumed_by uuid REFERENCES portal.accounts, revoked boolean NOT NULL DEFAULT false, CHECK((role='tenant')=(tenancy_id IS NOT NULL)),
 FOREIGN KEY(tenancy_id,property_id) REFERENCES portal.tenancies(id,property_id)
);
CREATE TABLE portal.requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 property_id uuid NOT NULL REFERENCES portal.properties, tenancy_id uuid,
 owner_id uuid NOT NULL REFERENCES portal.accounts, source text NOT NULL CHECK(source IN ('tenant','client')),
 kind text NOT NULL CHECK(kind IN ('request','service')), category text NOT NULL, subtype text NOT NULL DEFAULT '',
 subject text NOT NULL, context text NOT NULL DEFAULT '', preference text NOT NULL DEFAULT '',
 priority text NOT NULL CHECK(priority IN ('Routine','Urgent')), urgent_kind text NOT NULL DEFAULT 'Not applicable',
 status text NOT NULL DEFAULT 'Received' CHECK(status IN ('Received','In progress','Action required','Resolved','Closed')),
 team text NOT NULL DEFAULT 'Unassigned', shared_client boolean NOT NULL DEFAULT false,
 sensitive boolean NOT NULL DEFAULT false, urgent_ack text, resolution_feedback text,
 revision integer NOT NULL DEFAULT 1, created timestamptz NOT NULL DEFAULT now(), updated timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenancy_id,property_id) REFERENCES portal.tenancies(id,property_id),
 CHECK((source='tenant')=(tenancy_id IS NOT NULL)), CHECK(NOT(sensitive AND shared_client)), UNIQUE(id,property_id)
);
CREATE INDEX ON portal.requests(property_id,updated DESC);
CREATE INDEX ON portal.requests(owner_id,updated DESC);
CREATE TABLE portal.messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, request_id uuid NOT NULL REFERENCES portal.requests,
 author uuid NOT NULL REFERENCES portal.accounts, audience text NOT NULL CHECK(audience IN ('tenant','client','staff')),
 body text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON portal.messages(request_id,id);
CREATE TABLE portal.approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL, property_id uuid NOT NULL,
 issued_by uuid NOT NULL REFERENCES portal.accounts, recipient uuid NOT NULL REFERENCES portal.accounts, description text NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 0 AND 100000000), status text NOT NULL DEFAULT 'Pending'
 CHECK(status IN ('Pending','Approved','Declined')), decided_by uuid REFERENCES portal.accounts, decision_note text,
 decided_at timestamptz, FOREIGN KEY(request_id,property_id) REFERENCES portal.requests(id,property_id),
 CHECK(decided_by IS NULL OR decided_by<>issued_by)
);
CREATE TABLE portal.work_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), approval_id uuid NOT NULL UNIQUE REFERENCES portal.approvals,
 status text NOT NULL DEFAULT 'Ready' CHECK(status IN ('Ready','In progress','Completed','Cancelled'))
);
CREATE TABLE portal.appointments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES portal.requests, title text NOT NULL,
 starts timestamptz NOT NULL, ends timestamptz NOT NULL CHECK(ends>starts), active boolean NOT NULL DEFAULT true,
 response text, response_note text, instructions text NOT NULL DEFAULT '', updated timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ON portal.appointments(request_id) WHERE active;
CREATE TABLE portal.documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES portal.requests,
 title text NOT NULL, body text NOT NULL, issued_by uuid NOT NULL REFERENCES portal.accounts, recipient uuid NOT NULL REFERENCES portal.accounts,
 issued_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE portal.invoices (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES portal.properties, recipient uuid NOT NULL REFERENCES portal.accounts,
 reference text NOT NULL, amount_cents bigint NOT NULL CHECK(amount_cents BETWEEN 0 AND 100000000),
 state text NOT NULL CHECK(state IN ('Issued','Processing','Paid','Overdue','Void','Refunded','Uncollectible')), issued_at timestamptz NOT NULL, UNIQUE(recipient,reference)
);
-- Published terms and catalogue entries are inserted by the commercial data owner.
CREATE TABLE portal.agreement_versions (
 version text PRIMARY KEY, title text NOT NULL, terms text NOT NULL CHECK(length(terms)>0)
);
CREATE TRIGGER agreement_version_immutable BEFORE UPDATE OR DELETE ON portal.agreement_versions FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TABLE portal.quote_catalogue (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), version text NOT NULL, sector text NOT NULL CHECK(sector IN ('residential','commercial','co-living','co-working','construction','subscriptions')),
 service_code text NOT NULL, title text NOT NULL, unit_ex_gst_cents integer NOT NULL CHECK(unit_ex_gst_cents BETWEEN 0 AND 100000000),
 unit_gst_cents integer NOT NULL CHECK(unit_gst_cents BETWEEN 0 AND 100000000), terms_version text NOT NULL REFERENCES portal.agreement_versions,
 active boolean NOT NULL DEFAULT false, UNIQUE(version,sector,service_code)
);
CREATE TABLE portal.stripe_invoice_bindings (
 mode text CHECK(mode IN ('test','live')), account_ref text, invoice_ref text, customer_ref text NOT NULL,
 property_id uuid NOT NULL REFERENCES portal.properties, recipient uuid NOT NULL REFERENCES portal.accounts,
 local_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), PRIMARY KEY(mode,account_ref,invoice_ref)
);
CREATE TABLE portal.stripe_events (
 event_key text PRIMARY KEY, invoice_ref text NOT NULL, received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE portal.attachments (
 id uuid PRIMARY KEY, request_id uuid NOT NULL REFERENCES portal.requests, uploader uuid NOT NULL REFERENCES portal.accounts,
 audience text NOT NULL CHECK(audience IN ('client','tenant','staff')), filename text NOT NULL, object_ref jsonb NOT NULL,
 state text NOT NULL DEFAULT 'quarantined' CHECK(state IN ('quarantined','released','rejected'))
);
CREATE TABLE portal.outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid REFERENCES portal.requests, kind text NOT NULL CHECK(kind IN ('email','scan')),
 event text NOT NULL, recipient uuid REFERENCES portal.accounts, attachment_id uuid REFERENCES portal.attachments,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','leased','delivered','dead_letter')),
 attempts integer NOT NULL DEFAULT 0, available_at timestamptz NOT NULL DEFAULT now(), lease uuid, lease_until timestamptz,
 result jsonb, CHECK((kind='scan')=(attachment_id IS NOT NULL)), CHECK((kind='email')=(recipient IS NOT NULL))
);
CREATE INDEX ON portal.outbox(state,available_at);
CREATE TABLE portal.audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid NOT NULL REFERENCES portal.accounts, event text NOT NULL,
 record_id uuid NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE ON portal.audit FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TABLE portal.receipts (
 actor uuid REFERENCES portal.accounts, key uuid, fingerprint text NOT NULL, result jsonb, created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(actor,key)
);
COMMIT;

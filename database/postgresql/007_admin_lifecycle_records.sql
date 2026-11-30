-- Additive development operational records. Preserve existing row shapes and identifiers.
BEGIN;
ALTER TABLE portal.approvals DROP CONSTRAINT approvals_status_check;
ALTER TABLE portal.approvals ADD CONSTRAINT approvals_status_check CHECK(status IN ('Pending','Approved','Declined','Withdrawn'));
CREATE TABLE foundation.quotation_revisions (
 approval_id uuid PRIMARY KEY REFERENCES portal.approvals,
 previous_id uuid UNIQUE NOT NULL REFERENCES portal.approvals,
 author uuid NOT NULL REFERENCES portal.accounts,
 reason text NOT NULL CHECK(length(reason)>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(approval_id<>previous_id)
);
CREATE TABLE foundation.outcome_reports (
 document_id uuid PRIMARY KEY REFERENCES portal.documents,
 request_id uuid NOT NULL REFERENCES portal.requests,
 recorded_by uuid NOT NULL REFERENCES portal.accounts,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE foundation.notice_withdrawals (
 notice_id uuid PRIMARY KEY REFERENCES portal.notices,
 actor uuid NOT NULL REFERENCES portal.accounts,
 reason text NOT NULL CHECK(length(reason)>0),
 replacement_id uuid UNIQUE REFERENCES portal.notices,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(replacement_id IS DISTINCT FROM notice_id)
);
CREATE TABLE foundation.enquiries (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 150),
 organisation text NOT NULL DEFAULT '',
 email text NOT NULL CHECK(length(email)<=254),
 sector text NOT NULL CHECK(sector IN ('residential','commercial','co-living','co-working','construction','subscriptions')),
 subject text NOT NULL CHECK(length(subject) BETWEEN 1 AND 150),
 details text NOT NULL CHECK(length(details) BETWEEN 1 AND 2000),
 owner_id uuid NOT NULL REFERENCES portal.accounts,
 assignee uuid REFERENCES portal.accounts,
 status text NOT NULL DEFAULT 'New' CHECK(status IN ('New','Assessing','Awaiting customer','Converted','Closed')),
 revision integer NOT NULL DEFAULT 1,
 application_id uuid UNIQUE REFERENCES onboarding.applications,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((status='Converted')=(application_id IS NOT NULL))
);
CREATE INDEX ON foundation.enquiries(assignee,updated_at DESC);
CREATE TABLE foundation.enquiry_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 enquiry_id uuid NOT NULL REFERENCES foundation.enquiries,
 actor uuid NOT NULL REFERENCES portal.accounts,
 event text NOT NULL,
 note text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['quotation_revisions','outcome_reports','notice_withdrawals','enquiry_events'] LOOP
 EXECUTE format('CREATE TRIGGER immutable_record BEFORE UPDATE OR DELETE ON foundation.%I FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row()',t); END LOOP;
END $$;
COMMIT;

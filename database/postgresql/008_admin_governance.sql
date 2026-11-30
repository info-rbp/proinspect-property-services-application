BEGIN;
ALTER TABLE foundation.staff_invitations DROP CONSTRAINT staff_invitations_profile_check;
ALTER TABLE foundation.staff_invitations ADD CONSTRAINT staff_invitations_profile_check CHECK(profile IN ('operations','finance','operations_manager','support','coordinator','inspector','maintenance_coordinator','quality_reviewer','confidential_support','auditor'));
CREATE TABLE foundation.development_configuration (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('catalogue','knowledge','workflow','integration')),
 key text NOT NULL CHECK(length(key) BETWEEN 1 AND 150),
 version integer NOT NULL CHECK(version>0),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 author uuid NOT NULL REFERENCES portal.accounts,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(kind,key,version)
);
CREATE TABLE foundation.configuration_decisions (
 configuration_id uuid PRIMARY KEY REFERENCES foundation.development_configuration,
 reviewer uuid NOT NULL REFERENCES portal.accounts,
 decision text NOT NULL CHECK(decision IN ('Published','Rejected')),
 note text NOT NULL CHECK(length(note)>0),
 decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE foundation.ticket_reminders (
 request_id uuid NOT NULL REFERENCES portal.requests,
 kind text NOT NULL CHECK(kind IN ('followup','response_escalation')),
 due_at timestamptz NOT NULL,
 recipient uuid NOT NULL REFERENCES portal.accounts,
 outbox_id uuid NOT NULL UNIQUE REFERENCES portal.outbox,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(request_id,kind,due_at,recipient)
);
CREATE TABLE foundation.exception_reviews (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 job_id uuid NOT NULL REFERENCES portal.outbox,
 actor uuid NOT NULL REFERENCES portal.accounts,
 owner_id uuid REFERENCES portal.accounts,
 action text NOT NULL CHECK(action IN ('Assigned','Retry requested','Acknowledged','Resolved')),
 note text NOT NULL CHECK(length(note)>0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON foundation.exception_reviews(job_id,id DESC);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['development_configuration','configuration_decisions','ticket_reminders','exception_reviews'] LOOP
 EXECUTE format('CREATE TRIGGER immutable_record BEFORE UPDATE OR DELETE ON foundation.%I FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row()',t); END LOOP;
END $$;
COMMIT;

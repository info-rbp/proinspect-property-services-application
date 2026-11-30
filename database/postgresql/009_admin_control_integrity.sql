BEGIN;
CREATE TABLE foundation.delegation_decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 actor uuid NOT NULL REFERENCES portal.accounts,
 target uuid NOT NULL REFERENCES portal.accounts,
 property_id uuid NOT NULL REFERENCES portal.properties,
 authority text NOT NULL CHECK(authority IN ('Grant','Revoke')),
 limit_cents bigint NOT NULL CHECK(limit_cents BETWEEN 0 AND 100000000),
 evidence text NOT NULL CHECK(length(evidence) BETWEEN 1 AND 150),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(actor<>target),
 CHECK(authority<>'Revoke' OR limit_cents=0)
);
CREATE TRIGGER delegation_immutable BEFORE UPDATE OR DELETE ON foundation.delegation_decisions
 FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
ALTER TABLE portal.documents ADD UNIQUE(id,request_id);
ALTER TABLE foundation.outcome_reports ADD FOREIGN KEY(document_id,request_id) REFERENCES portal.documents(id,request_id);
COMMIT;

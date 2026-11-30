BEGIN;
CREATE TABLE foundation.import_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source text NOT NULL, input_hash text NOT NULL,
 operation text NOT NULL CHECK(operation IN ('preview','apply','rollback')), parent_id uuid REFERENCES foundation.import_runs,
 outcome text NOT NULL CHECK(outcome IN ('accepted','rejected')), report jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER immutable_import_run BEFORE UPDATE OR DELETE ON foundation.import_runs FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TABLE foundation.import_keys (
 source text NOT NULL, entity text NOT NULL, external_key text NOT NULL, target_id text NOT NULL,
 input_hash text NOT NULL, target_hash text NOT NULL, run_id uuid NOT NULL REFERENCES foundation.import_runs DEFERRABLE INITIALLY DEFERRED,
 created boolean NOT NULL, position integer NOT NULL, PRIMARY KEY(source,entity,external_key), UNIQUE(source,entity,target_id)
);
CREATE INDEX import_target ON foundation.import_keys(entity,target_id);
CREATE INDEX import_batch ON foundation.import_keys(run_id,position);
COMMIT;

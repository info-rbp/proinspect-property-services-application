-- Global account authority is distinct from property and organisation access scopes.
BEGIN;
ALTER TABLE foundation.access_administrators ADD COLUMN global_authority boolean NOT NULL DEFAULT false;
COMMIT;

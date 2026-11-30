BEGIN;
CREATE TABLE foundation.ticket_edit_sessions (
 request_id uuid PRIMARY KEY REFERENCES portal.requests,
 account_id uuid NOT NULL REFERENCES portal.accounts,
 acquired_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 CHECK(expires_at>acquired_at)
);
COMMIT;

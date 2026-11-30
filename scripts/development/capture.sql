CREATE SCHEMA IF NOT EXISTS dev_capture;
REVOKE ALL ON SCHEMA dev_capture FROM PUBLIC;
CREATE TABLE IF NOT EXISTS dev_capture.identities (email text PRIMARY KEY, subject text UNIQUE NOT NULL, label text NOT NULL, staff boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS dev_capture.mailbox (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recipient text NOT NULL, content text NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS dev_capture.objects (object text PRIMARY KEY, generation bigint GENERATED ALWAYS AS IDENTITY UNIQUE, sha256 text NOT NULL, mime text NOT NULL, bytes bytea NOT NULL);
CREATE TABLE IF NOT EXISTS dev_capture.deliveries (key text PRIMARY KEY, provider text NOT NULL, payload jsonb NOT NULL, result jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS dev_capture.health (provider text PRIMARY KEY, available boolean NOT NULL DEFAULT true);
CREATE TABLE IF NOT EXISTS dev_capture.scan_fixtures (sha256 text PRIMARY KEY, verdict text NOT NULL CHECK(verdict IN ('clean','infected')));
CREATE TABLE IF NOT EXISTS dev_capture.invoices (reference text PRIMARY KEY, invoice jsonb NOT NULL);

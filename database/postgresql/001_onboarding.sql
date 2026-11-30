-- Proposed operational schema; rehearsal only. Not applied to a live database.
-- The operational backend owns access checks and the existing customer/property/project records.
BEGIN;
CREATE SCHEMA IF NOT EXISTS onboarding;
REVOKE ALL ON SCHEMA onboarding FROM PUBLIC;
CREATE TABLE onboarding.applications (
 id uuid PRIMARY KEY, applicant_subject text NOT NULL, applicant_client_ref text,
 sector text NOT NULL CHECK(sector IN ('residential','commercial','co-living','co-working','construction','subscriptions')),
 workflow_id text NOT NULL, workflow_version text NOT NULL, revision bigint NOT NULL DEFAULT 1 CHECK(revision>0),
 status text NOT NULL CHECK(status IN ('draft','submitted','under_assessment','information_required','proposal_issued','awaiting_agreement','awaiting_payment','approved','activated','discovery_complete','declined','withdrawn','cancelled','expired')),
 assignee_subject text, authority_verified boolean NOT NULL DEFAULT false, evidence_verified boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz
);
CREATE INDEX application_owner ON onboarding.applications(applicant_subject,updated_at DESC);
CREATE INDEX application_queue ON onboarding.applications(status,assignee_subject,updated_at);
CREATE TABLE onboarding.step_responses (
 application_id uuid NOT NULL REFERENCES onboarding.applications(id), step_id text NOT NULL,
 workflow_version text NOT NULL, revision bigint NOT NULL CHECK(revision>0), response jsonb NOT NULL CHECK(jsonb_typeof(response)='object'),
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(application_id,step_id)
);
CREATE TABLE onboarding.submission_snapshots (
 application_id uuid NOT NULL REFERENCES onboarding.applications(id), revision bigint NOT NULL CHECK(revision>0),
 workflow_version text NOT NULL, response jsonb NOT NULL CHECK(jsonb_typeof(response)='object'), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(application_id,revision)
);
CREATE TABLE onboarding.application_assets (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), asset_type text NOT NULL CHECK(asset_type IN ('property','facility','project')),
 authoritative_ref text, provisional_data jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(provisional_data)='object'), authority_status text NOT NULL CHECK(authority_status IN ('pending','verified','rejected')),
 UNIQUE(application_id,asset_type,authoritative_ref)
);
CREATE TABLE onboarding.application_documents (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), document_ref text NOT NULL,
 grant_ref text NOT NULL, scan_status text NOT NULL CHECK(scan_status IN ('pending','cleared','rejected','quarantined')),
 classification text NOT NULL CHECK(classification IN ('general','restricted')), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(application_id,document_ref)
);
CREATE TABLE onboarding.reviews (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), revision bigint NOT NULL, reviewer_subject text NOT NULL,
 decision text NOT NULL CHECK(decision IN ('authority_verified','evidence_verified','information_required','recommend_approve','approve','decline','mobilisation_ready')),
 independent_approver_subject text CHECK(independent_approver_subject IS NULL OR independent_approver_subject<>reviewer_subject),
 reason text, evidence_refs jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(evidence_refs)='array'), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE onboarding.information_requests (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), requested_by text NOT NULL,
 question text NOT NULL, answer text, created_at timestamptz NOT NULL DEFAULT now(), answered_at timestamptz,
 CHECK((answer IS NULL)=(answered_at IS NULL))
);
CREATE TABLE onboarding.proposals (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), version integer NOT NULL CHECK(version>0),
 author_subject text NOT NULL, issuer_subject text CHECK(issuer_subject IS NULL OR issuer_subject<>author_subject),
 catalogue_version text NOT NULL, terms_version text NOT NULL, content_hash text NOT NULL CHECK(content_hash ~ '^[a-f0-9]{64}$'),
 scope jsonb NOT NULL CHECK(jsonb_typeof(scope)='object'), currency text NOT NULL CHECK(currency='AUD'), ex_gst_cents bigint NOT NULL CHECK(ex_gst_cents>=0), gst_cents bigint NOT NULL CHECK(gst_cents>=0),
 total_cents bigint GENERATED ALWAYS AS (ex_gst_cents+gst_cents) STORED,
 payment_required boolean NOT NULL, status text NOT NULL CHECK(status IN ('draft','issued','accepted','superseded','declined','expired')),
 expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(application_id,version), UNIQUE(id,application_id),
 CHECK(status NOT IN ('issued','accepted') OR issuer_subject IS NOT NULL)
);
CREATE TABLE onboarding.proposal_items (
 id uuid PRIMARY KEY, proposal_id uuid NOT NULL REFERENCES onboarding.proposals(id), service_code text NOT NULL, quantity integer NOT NULL CHECK(quantity>0), unit_ex_gst_cents bigint NOT NULL CHECK(unit_ex_gst_cents>=0), scope jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(scope)='object')
);
CREATE TABLE onboarding.agreement_receipts (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), proposal_id uuid NOT NULL UNIQUE,
 accepted_by text NOT NULL, legal_document_ref text NOT NULL, document_version text NOT NULL, content_hash text NOT NULL CHECK(content_hash ~ '^[a-f0-9]{64}$'), accepted_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(proposal_id,application_id) REFERENCES onboarding.proposals(id,application_id)
);
CREATE TABLE onboarding.payment_requirements (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), proposal_id uuid NOT NULL UNIQUE,
 authoritative_payment_ref text UNIQUE, amount_cents bigint NOT NULL CHECK(amount_cents>0), currency text NOT NULL CHECK(currency='AUD'),
 status text NOT NULL CHECK(status IN ('pending','requires_action','verified','failed','cancelled','refunded')), verified_at timestamptz,
 FOREIGN KEY(proposal_id,application_id) REFERENCES onboarding.proposals(id,application_id), CHECK(status<>'verified' OR (authoritative_payment_ref IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE TABLE onboarding.application_links (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), domain text NOT NULL CHECK(domain IN ('client','property','organisation','engagement','booking','project','subscription','occupancy')),
 authoritative_ref text NOT NULL, activated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(application_id,domain,authoritative_ref)
);
CREATE TABLE onboarding.events (
 id uuid PRIMARY KEY, application_id uuid NOT NULL REFERENCES onboarding.applications(id), actor_subject text NOT NULL, revision bigint NOT NULL CHECK(revision>0),
 event_type text NOT NULL, from_status text, to_status text NOT NULL, correlation_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE onboarding.outbox (
 event_id uuid PRIMARY KEY REFERENCES onboarding.events(id), topic text NOT NULL, payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','leased','delivered','dead_letter')), attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0), next_attempt_at timestamptz NOT NULL DEFAULT now(), leased_until timestamptz, delivered_at timestamptz
);
CREATE INDEX outbox_pending ON onboarding.outbox(state,next_attempt_at);
CREATE TABLE onboarding.idempotency_receipts (
 actor_subject text NOT NULL, idempotency_key text NOT NULL, request_hash text NOT NULL CHECK(request_hash ~ '^[a-f0-9]{64}$'),
 response_code integer NOT NULL CHECK(response_code BETWEEN 200 AND 599), response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, PRIMARY KEY(actor_subject,idempotency_key)
);
CREATE TABLE onboarding.invitation_handoffs (
 id uuid PRIMARY KEY, token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[a-f0-9]{64}$'), recipient_subject text NOT NULL, authoritative_invitation_ref text NOT NULL,
 expires_at timestamptz NOT NULL, consumed_at timestamptz
);
CREATE TABLE onboarding.activation_jobs (
 application_id uuid PRIMARY KEY REFERENCES onboarding.applications(id), idempotency_key uuid NOT NULL UNIQUE, state text NOT NULL CHECK(state IN ('pending','running','complete','failed')),
 last_error_code text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION onboarding.immutable_row() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Immutable onboarding evidence'; END; $$;
CREATE TRIGGER snapshots_immutable BEFORE UPDATE OR DELETE ON onboarding.submission_snapshots FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TRIGGER reviews_immutable BEFORE UPDATE OR DELETE ON onboarding.reviews FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TRIGGER events_immutable BEFORE UPDATE OR DELETE ON onboarding.events FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TRIGGER agreement_immutable BEFORE UPDATE OR DELETE ON onboarding.agreement_receipts FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE FUNCTION onboarding.proposal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF OLD.application_id<>NEW.application_id OR OLD.version<>NEW.version OR OLD.author_subject<>NEW.author_subject OR OLD.catalogue_version<>NEW.catalogue_version OR OLD.terms_version<>NEW.terms_version OR OLD.content_hash<>NEW.content_hash OR OLD.scope<>NEW.scope OR OLD.currency<>NEW.currency OR OLD.ex_gst_cents<>NEW.ex_gst_cents OR OLD.gst_cents<>NEW.gst_cents OR OLD.payment_required<>NEW.payment_required OR OLD.expires_at IS DISTINCT FROM NEW.expires_at THEN RAISE EXCEPTION 'Immutable proposal content'; END IF; RETURN NEW; END; $$;
CREATE TRIGGER proposal_content_immutable BEFORE UPDATE ON onboarding.proposals FOR EACH ROW EXECUTE FUNCTION onboarding.proposal_guard();
REVOKE ALL ON ALL TABLES IN SCHEMA onboarding FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA onboarding FROM PUBLIC;
-- Grant application-specific privileges only in reviewed environment provisioning.
COMMIT;

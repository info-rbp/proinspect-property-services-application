-- Additive operational relationships. No customer data or access grants are created.
BEGIN;
CREATE SCHEMA foundation;
REVOKE ALL ON SCHEMA foundation FROM PUBLIC;

CREATE TABLE foundation.organisations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text UNIQUE NOT NULL, name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('agency','company','strata','contractor','other'))
);
CREATE TABLE foundation.customers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text UNIQUE NOT NULL, name text NOT NULL,
 organisation_id uuid UNIQUE REFERENCES foundation.organisations,
 account_id uuid UNIQUE REFERENCES portal.accounts, CHECK (organisation_id IS NULL OR account_id IS NULL)
);
CREATE TABLE foundation.memberships (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organisation_id uuid NOT NULL REFERENCES foundation.organisations,
 account_id uuid NOT NULL REFERENCES portal.accounts, responsibility text NOT NULL CHECK(responsibility IN ('administrator','manager','delegate','member')),
 starts date NOT NULL, ends date CHECK(ends >= starts), UNIQUE(organisation_id,account_id,starts)
);
CREATE UNIQUE INDEX membership_current ON foundation.memberships(organisation_id,account_id) WHERE ends IS NULL;
CREATE INDEX ON foundation.memberships(account_id,organisation_id);
CREATE TABLE foundation.portfolios (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text NOT NULL UNIQUE, name text NOT NULL,
 customer_id uuid NOT NULL REFERENCES foundation.customers
);
CREATE TABLE foundation.portfolio_properties (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), portfolio_id uuid NOT NULL REFERENCES foundation.portfolios,
 property_id uuid NOT NULL REFERENCES portal.properties, UNIQUE(portfolio_id,property_id)
);
CREATE TABLE foundation.property_parties (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES portal.properties,
 customer_id uuid NOT NULL REFERENCES foundation.customers, relationship text NOT NULL CHECK(relationship IN ('owner','manager','delegate','occupier')),
 starts date NOT NULL, ends date CHECK(ends >= starts), UNIQUE(property_id,customer_id,relationship,starts)
);
CREATE INDEX ON foundation.property_parties(customer_id,property_id);
-- Sector programmes can overlap. V.2 sector identifies the physical property/intake workflow.
CREATE TABLE foundation.property_programmes (
 property_id uuid REFERENCES portal.properties, programme text CHECK(programme IN
 ('residential','commercial','strata','co-living','co-working','construction','maintenance','modular','subscriptions')),
 classification text NOT NULL, PRIMARY KEY(property_id,programme)
);
CREATE TABLE foundation.assets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES portal.properties, parent_id uuid,
 kind text NOT NULL CHECK(kind IN ('building','unit','room','shared_facility','commercial_asset','specialist_asset')),
 reference text NOT NULL, name text NOT NULL, UNIQUE(id,property_id), UNIQUE(property_id,reference),
 CHECK(parent_id IS DISTINCT FROM id), FOREIGN KEY(parent_id,property_id) REFERENCES foundation.assets(id,property_id)
);
-- A move is a new historical placement, not an in-place change to ancestry.
CREATE FUNCTION foundation.fixed_asset_parent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF ROW(NEW.parent_id,NEW.property_id) IS DISTINCT FROM ROW(OLD.parent_id,OLD.property_id) THEN
 RAISE EXCEPTION 'Asset placement is immutable'; END IF; RETURN NEW; END $$;
CREATE TRIGGER asset_placement BEFORE UPDATE ON foundation.assets FOR EACH ROW EXECUTE FUNCTION foundation.fixed_asset_parent();
CREATE TABLE foundation.occupancies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenancy_id uuid NOT NULL, property_id uuid NOT NULL, asset_id uuid,
 customer_id uuid NOT NULL REFERENCES foundation.customers, relationship text NOT NULL CHECK(relationship IN ('leaseholder','occupant','contact')),
 starts date NOT NULL, ends date CHECK(ends >= starts), UNIQUE(tenancy_id,customer_id,starts),
 FOREIGN KEY(tenancy_id,property_id) REFERENCES portal.tenancies(id,property_id),
 FOREIGN KEY(asset_id,property_id) REFERENCES foundation.assets(id,property_id)
);
CREATE UNIQUE INDEX current_occupant ON foundation.occupancies(tenancy_id,customer_id) WHERE ends IS NULL;
CREATE INDEX ON foundation.occupancies(customer_id,starts);
CREATE TABLE foundation.workers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text UNIQUE NOT NULL, name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('staff','contractor')), account_id uuid UNIQUE REFERENCES portal.accounts,
 organisation_id uuid REFERENCES foundation.organisations
);
CREATE TABLE foundation.assignments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL REFERENCES portal.requests,
 worker_id uuid NOT NULL REFERENCES foundation.workers, responsibility text NOT NULL, starts date NOT NULL, ends date CHECK(ends>=starts),
 UNIQUE(request_id,worker_id,responsibility,starts)
);
CREATE TABLE foundation.inspections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text UNIQUE NOT NULL, property_id uuid NOT NULL REFERENCES portal.properties,
 request_id uuid, asset_id uuid, inspected_on date NOT NULL, UNIQUE(id,property_id),
 FOREIGN KEY(request_id,property_id) REFERENCES portal.requests(id,property_id),
 FOREIGN KEY(asset_id,property_id) REFERENCES foundation.assets(id,property_id)
);
CREATE TABLE foundation.document_versions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES portal.properties, inspection_id uuid,
 reference text NOT NULL, version integer NOT NULL CHECK(version>0), title text NOT NULL, source_ref text NOT NULL,
 UNIQUE(property_id,reference,version), FOREIGN KEY(inspection_id,property_id) REFERENCES foundation.inspections(id,property_id)
);
-- Historical document references carry no download permissions and do not publish content.
CREATE TABLE foundation.enrolments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text UNIQUE NOT NULL, customer_id uuid NOT NULL REFERENCES foundation.customers,
 property_id uuid NOT NULL REFERENCES portal.properties, product_id uuid NOT NULL REFERENCES portal.quote_catalogue,
 starts date NOT NULL, ends date CHECK(ends>=starts), UNIQUE(id,property_id)
);
CREATE TABLE foundation.entitlements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), enrolment_id uuid NOT NULL REFERENCES foundation.enrolments,
 service_id uuid NOT NULL REFERENCES portal.quote_catalogue, units integer NOT NULL CHECK(units>0), UNIQUE(enrolment_id,service_id)
);
CREATE TABLE foundation.recurring_services (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text NOT NULL UNIQUE, property_id uuid NOT NULL REFERENCES portal.properties,
 service_id uuid NOT NULL REFERENCES portal.quote_catalogue, enrolment_id uuid, interval_days integer NOT NULL CHECK(interval_days>0),
 starts date NOT NULL, ends date CHECK(ends>=starts), FOREIGN KEY(enrolment_id,property_id) REFERENCES foundation.enrolments(id,property_id)
);
ALTER TABLE portal.invoices ADD UNIQUE(id,property_id);
ALTER TABLE portal.approvals ADD UNIQUE(id,property_id);
CREATE TABLE foundation.obligations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reference text UNIQUE NOT NULL, property_id uuid NOT NULL REFERENCES portal.properties,
 customer_id uuid NOT NULL REFERENCES foundation.customers, invoice_id uuid, approval_id uuid,
 due_on date NOT NULL, cents bigint NOT NULL CHECK(cents>0), currency text NOT NULL DEFAULT 'AUD' CHECK(currency='AUD'),
 UNIQUE(id,property_id), FOREIGN KEY(invoice_id,property_id) REFERENCES portal.invoices(id,property_id),
 FOREIGN KEY(approval_id,property_id) REFERENCES portal.approvals(id,property_id)
);
CREATE TABLE foundation.transaction_refs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES portal.properties, provider text NOT NULL,
 mode text NOT NULL CHECK(mode IN ('test','live')), account_ref text NOT NULL, reference text NOT NULL,
 cents bigint NOT NULL CHECK(cents>0), currency text NOT NULL CHECK(currency='AUD'),
 UNIQUE(provider,mode,account_ref,reference), UNIQUE(id,property_id)
);
CREATE TABLE foundation.allocation_refs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, transaction_id uuid NOT NULL, obligation_id uuid NOT NULL,
 cents bigint NOT NULL CHECK(cents>0), UNIQUE(transaction_id,obligation_id),
 FOREIGN KEY(transaction_id,property_id) REFERENCES foundation.transaction_refs(id,property_id),
 FOREIGN KEY(obligation_id,property_id) REFERENCES foundation.obligations(id,property_id)
);
-- Allocations are imported evidence, never ledger postings. Serialize competing allocations.
CREATE FUNCTION foundation.check_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE capacity bigint; due bigint;
BEGIN
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Correct an allocation through a reconciled replacement'; END IF;
 SELECT cents INTO capacity FROM foundation.transaction_refs WHERE id=NEW.transaction_id FOR UPDATE;
 SELECT cents INTO due FROM foundation.obligations WHERE id=NEW.obligation_id FOR UPDATE;
 IF (SELECT COALESCE(sum(cents),0) FROM foundation.allocation_refs WHERE transaction_id=NEW.transaction_id)+NEW.cents>capacity
 OR (SELECT COALESCE(sum(cents),0) FROM foundation.allocation_refs WHERE obligation_id=NEW.obligation_id)+NEW.cents>due THEN
 RAISE EXCEPTION 'Allocation exceeds the referenced amount' USING ERRCODE='23514'; END IF; RETURN NEW;
END $$;
CREATE TRIGGER allocation_amount BEFORE INSERT OR UPDATE ON foundation.allocation_refs FOR EACH ROW EXECUTE FUNCTION foundation.check_allocation();

CREATE TABLE foundation.access_administrators (account_id uuid PRIMARY KEY REFERENCES portal.accounts);
CREATE TABLE foundation.access_scopes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), administrator uuid NOT NULL REFERENCES foundation.access_administrators,
 property_id uuid REFERENCES portal.properties, organisation_id uuid REFERENCES foundation.organisations,
 CHECK(num_nonnulls(property_id,organisation_id)=1), UNIQUE(administrator,property_id), UNIQUE(administrator,organisation_id)
);
CREATE TABLE foundation.staff_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_hash text UNIQUE NOT NULL, issuer uuid NOT NULL REFERENCES foundation.access_administrators,
 target uuid NOT NULL REFERENCES portal.accounts, property_id uuid NOT NULL REFERENCES portal.properties,
 profile text NOT NULL CHECK(profile IN ('operations','finance')), expires timestamptz NOT NULL, used_at timestamptz, revoked_at timestamptz,
 CHECK(issuer<>target)
);
CREATE TABLE foundation.history (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recorded_at timestamptz NOT NULL DEFAULT now(), actor uuid REFERENCES portal.accounts,
 context_id uuid, relation text NOT NULL, action text NOT NULL, record_key jsonb NOT NULL, details jsonb NOT NULL
);
CREATE INDEX ON foundation.history(relation,recorded_at DESC);
CREATE TRIGGER history_immutable BEFORE UPDATE OR DELETE ON foundation.history FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE FUNCTION foundation.record_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE row_data jsonb; keys jsonb; details jsonb; prior jsonb;
BEGIN
 row_data:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 prior:=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END;
 SELECT coalesce(jsonb_object_agg(key,value),'{}') INTO keys FROM jsonb_each(row_data)
 WHERE key IN ('id','account_id','organisation_id','property_id','tenancy_id','role','programme');
 -- Record only permission/state values. Never copy contact, narrative, secret or financial payloads.
 SELECT coalesce(jsonb_object_agg(key,jsonb_build_array(prior->key,CASE WHEN TG_OP<>'DELETE' THEN value END)),'{}') INTO details FROM jsonb_each(row_data)
 WHERE (key LIKE 'can\_%' OR key IN ('enabled','active','approval_limit_cents','responsibility','ends','revoked','profile'))
 AND (TG_OP='DELETE' OR value IS DISTINCT FROM prior->key);
 INSERT INTO foundation.history(actor,context_id,relation,action,record_key,details)
 VALUES(NULLIF(current_setting('proinspect.actor',true),'')::uuid,NULLIF(current_setting('proinspect.context',true),'')::uuid,TG_TABLE_SCHEMA||'.'||TG_TABLE_NAME,TG_OP,keys,details);
 RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
 FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='foundation' AND tablename<>'history' LOOP
 EXECUTE format('CREATE TRIGGER track_change AFTER INSERT OR UPDATE OR DELETE ON foundation.%I FOR EACH ROW EXECUTE FUNCTION foundation.record_change()',t); END LOOP;
 FOREACH t IN ARRAY ARRAY['property_access','tenancy_members','intake_staff','invitations'] LOOP
 EXECUTE format('CREATE TRIGGER track_change AFTER INSERT OR UPDATE OR DELETE ON portal.%I FOR EACH ROW EXECUTE FUNCTION foundation.record_change()',t); END LOOP;
END $$;
CREATE TRIGGER account_status AFTER UPDATE OF enabled ON portal.accounts FOR EACH ROW WHEN(OLD.enabled IS DISTINCT FROM NEW.enabled) EXECUTE FUNCTION foundation.record_change();
REVOKE ALL ON ALL TABLES IN SCHEMA foundation FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA foundation FROM PUBLIC;
COMMIT;

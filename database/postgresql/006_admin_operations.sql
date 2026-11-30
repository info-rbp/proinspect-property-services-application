-- Phase 2: additive, development-only operational controls. No grants or customer data created.
BEGIN;
CREATE TABLE foundation.ticket_controls (
 request_id uuid PRIMARY KEY REFERENCES portal.requests,
 assignee uuid REFERENCES portal.accounts,
 response_due timestamptz,
 first_response_at timestamptz,
 followup_at timestamptz,
 rule_id uuid
);
CREATE INDEX ticket_controls_assignee ON foundation.ticket_controls(assignee);
CREATE TABLE foundation.routing_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 property_id uuid NOT NULL REFERENCES portal.properties,
 category text NOT NULL,
 priority text NOT NULL CHECK(priority IN ('Routine','Urgent')),
 version integer NOT NULL CHECK(version>0),
 team text NOT NULL,
 response_minutes integer NOT NULL CHECK(response_minutes BETWEEN 1 AND 43200),
 enabled boolean NOT NULL,
 author uuid NOT NULL REFERENCES portal.accounts,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(property_id,category,priority,version)
);
ALTER TABLE foundation.ticket_controls ADD FOREIGN KEY(rule_id) REFERENCES foundation.routing_rules;
CREATE TRIGGER routing_rules_immutable BEFORE UPDATE OR DELETE ON foundation.routing_rules
 FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TABLE foundation.ticket_views (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES portal.accounts,
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 80),
 filters jsonb NOT NULL CHECK(jsonb_typeof(filters)='object'),
 UNIQUE(account_id,name)
);
CREATE TABLE foundation.ticket_links (
 left_id uuid NOT NULL,
 right_id uuid NOT NULL,
 property_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('Related','Possible duplicate')),
 author uuid NOT NULL REFERENCES portal.accounts,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(left_id,right_id),
 CHECK(left_id<right_id),
 FOREIGN KEY(left_id,property_id) REFERENCES portal.requests(id,property_id),
 FOREIGN KEY(right_id,property_id) REFERENCES portal.requests(id,property_id)
);
CREATE TABLE foundation.response_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 property_id uuid NOT NULL REFERENCES portal.properties,
 title text NOT NULL,
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
 version integer NOT NULL CHECK(version>0),
 enabled boolean NOT NULL,
 author uuid NOT NULL REFERENCES portal.accounts,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(property_id,title,version)
);
CREATE TRIGGER response_templates_immutable BEFORE UPDATE OR DELETE ON foundation.response_templates
 FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
CREATE TABLE foundation.ticket_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 request_id uuid NOT NULL REFERENCES portal.requests,
 actor uuid NOT NULL REFERENCES portal.accounts,
 event text NOT NULL,
 details jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_events_request ON foundation.ticket_events(request_id,id DESC);
CREATE TRIGGER ticket_events_immutable BEFORE UPDATE OR DELETE ON foundation.ticket_events
 FOR EACH ROW EXECUTE FUNCTION onboarding.immutable_row();
COMMIT;

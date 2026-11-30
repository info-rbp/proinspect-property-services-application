# ONB-002–004 — Operational onboarding development guide

The [unified production guide](UNIFIED_PRODUCTION.md) governs the consolidated release. This document records the original workstream.

**Status:** implemented local synthetic operations lab and enhanced hosted read-only preview. Proposed authoritative PostgreSQL migration/API contracts. No Cloud Run deployment, production data migration or release approval. This guide supersedes the earlier ONB-001 preview workflow descriptions where they differ.

## Run and review

From the repository root with Node 22.22.x / pnpm 10.17.1:

    pnpm install --frozen-lockfile
    pnpm dev:onboarding
    # read-only planning screens on http://127.0.0.1:8081
    # stop preview before starting the lab on the same port
    ONBOARDING_LAB_DB=/tmp/proinspect-onboarding-lab.sqlite pnpm dev:onboarding:lab
    # open http://127.0.0.1:8081/lab

Use only synthetic data. Select Sample applicant A or B, Sample reviewer, Sample independent approver. The lab binds loopback, requires exact configured Host and Origin, and cannot start in hosted Cloud Run. The database persists across process restarts; keep it outside the repository, use restrictive file permissions and delete the synthetic fixture when finished. A fixture sign-in is not real email verification, customer authority or production staff provisioning. `:memory:` is used for isolated tests only; never for Cloud Run persistence.

### Customer pages

- / — sector selection, standalone invitation entry and local account selection.
- /residential, /commercial, /co-living, /co-working, /construction, /subscriptions — enhanced guided forms (hosted preview) or explicit draft creation (local lab).
- /lab — synthetic account selection / sign-out (local only).
- /applications — scoped application register, status and category filters.
- /applications/:id — status, submitted requirements, evidence references, information requests, proposal acknowledgement, synthetic payment state, activation receipt and withdrawal where allowed.
- /applications/:id/edit — conditional forms with partial save/exit, resume first incomplete section, field and cross-field validation, editable review and submit.
- /invitation — recipient-bound fixture invitation verification; does not create live tenancy access.

### Administrative pages

- /admin — staff-only register, counts, category and status filters.
- /admin/:id — submitted responses, evidence references, assessment and decision history, information requests, draft and independently issued proposals, synthetic acknowledgement and payment receipts, approval and activation.
- Reviewer claims a submitted application, checks synthetic authority/evidence and can request further information or draft a proposal.
- Applicant responds, revises and resubmits; stale proposal drafts are superseded. Submissions are immutable snapshots.
- Independent approver issues a draft proposal or approves free registration, records test payment confirmation if required, and activates a synthetic engagement only after prerequisites. Discovery-only streams close without an operational link.
- No real files, agreements, reservations, price publication, money movement, notification delivery or operational access grants.

## Workflow decisions

| Stream | Branch and configuration | Release position |
| --- | --- | --- |
| Residential | Registration (no commercial stages); reviewed organisation; inspection/booking interest; ongoing support/quote. Scoped fixture assets and profile prefilling; tenancy-specific fields; validated property profile; multiple service IDs and repeatable property schedule | Catalogue, authority, capacity, price and terms must be independently approved before live booking |
| Commercial | Asset / service / reviewed manager / quote; business and authority evidence; building/floor/tenancy/asset details; scope | Discovery only; retired acquisition remains closed |
| Co-Living | Establish / existing / support; room-level structured register, ensuites/common facilities and capacity; indicative revenue and works/furnishing assumptions; independent proposal and readiness assessment | Assessment only pending approved legacy workflow mapping |
| Co-Working | Establish / existing / support; offices/desks/meeting rooms, optional structured workspace register and operating scope | Discovery only; membership, reservation and access management not assumed |
| Construction | New / existing / consultation; project stage/scope/budget/programme/dates and stakeholder inputs | Discovery only; assessed professional engagement requires approval |
| Subscriptions | Plan enquiry / existing customer add property / custom scope; property category, eligibility preference, frequency and start | Existing residential policy is not sale approval; all purchases disabled pending approved plans |
| Invitation | Separate recipient-bound one-time pathway; no property registration or purchase | Existing actual tenancy grants remain authoritative |

Service interests use the existing catalogue identifiers where known; scope: identifiers are discussion topics, not purchasable services. Hosted preview suppresses private form fields, collects no records and never sends selections. Marketing handover allows category and allowlisted residential service interest only; no identities, credentials, arbitrary URLs or return queries.

## Application lifecycle

Draft -> submitted -> under_assessment -> information_required -> resubmission, or independently approved free registration / issued proposal. Issued proposal -> version-bound acknowledgement -> awaiting_payment (only if applicable) -> approved -> synthetic activation or discovery_complete. Withdraw/decline permitted only in appropriate states. Payment, proposal, invitation, document and activation receipts are distinct from the application state. All persistent local mutations are scoped to sample actor, use optimistic revision and idempotency keys, and append immutable events. Outbox entries remain held (no delivery worker).

## Persistence and integration

The implemented local store uses SQLite fixture tables under apps/onboarding/server; it is not a production driver. The PostgreSQL migration under database/postgresql defines proposed authoritative application, steps, immutable submissions/reviews/events, assets, restricted document references, proposals/items, versioned acceptance, verified payment requirements, authoritative record links, outbox, invitation handoff, activation jobs and idempotency receipts. CI rehearses this migration and selected constraints in a disposable PostgreSQL container. Do not apply it to live Cloud SQL or D1.

The local API is specified in contracts/onboarding-local.openapi.json. The proposed operational contract in contracts/onboarding-operational.openapi.json defines identity/session, scoped assets and catalogue, drafts, submissions, evidence/upload, scheduling, pricing, proposals, agreements, checkout, payment reconciliation, activation, destination, invitations, staff assessment and domain events. These are contracts to implement and approve with the actual operational backend, not active routes or granted permissions.

| Domain | Existing legacy candidates | Required integration |
| --- | --- | --- |
| Identity and customer | users, sessions, clients, client_memberships, organisation_applications | Approved identity provider and relationship checks; no duplicate directory |
| Property | properties, client_property_links, residential_property_profiles | Authoritative asset reference; address claim review and duplicate detection |
| Occupancy | tenancies, tenancy_memberships, portal_invitations, co_living_occupancies | Recipient verification, expiry, current inviter and grant |
| Services and booking | services, v2_engagements, bookings, booking scheduler | Approved eligibility, price snapshot, capacity and idempotent hold |
| Co-Living | co_living_onboarding_projects / assessments / proposals / decisions / checks / tasks / variations | Preserve independent review and readiness rules |
| Construction | v2_capital_projects, v2_capital_programmes | Map intake to project management engagement, not duplicate project store |
| Subscriptions | residential_subscription_contracts, subscriptions, client_entitlements | Approved plan version, property coverage and provider reconciliation |
| Documents | documents, document_grants, private scanner | Signed upload and download, scan clearance, retention and grants |
| Payments | payments, payment_events, Stripe billing | Verified provider events, no card data or client payment claims |
| Notifications | outbox_events, queues | Durable held/published event, dedupe and retry with privacy-safe payload |
| Operational destinations | existing Client/Tenant/Staff workspaces | Server-resolved relationship and allowlisted route; no browser supplied grant |

Legacy names are verified historical inventory, not proof of available Cloud SQL tables or compatible current APIs. The operational backend is the authority until approved migration. No source credentials or legacy resource IDs are copied. The independent Cloud Run service remains nontransactional. Use private IAM for reviewer staging; for actual customer access approve identity ingress separately. The future backend must validate machine and end-user authority, use bounded HTTPS calls, Secret Manager, provider webhook verification, scoped object access, persistent transactions, audit and idempotency. Never enable the local synthetic session on Cloud Run.

## Testing and release gates

    pnpm test:onboarding
    pnpm exec playwright install chromium
    pnpm test:onboarding:browser
    pnpm check
    docker build --platform linux/amd64 -f apps/onboarding/Dockerfile -t proinspect-onboarding:local .

Dedicated GitHub workflow validates Node lifecycle/API, exact independent onboarding container, hosted-mode read-only behavior, customer/admin browser journey, mobile layout/accessibility and isolated PostgreSQL migration. Existing marketing verification remains unchanged except enhanced onboarding tests. No deployment trigger or live Google Cloud resources are modified. Review exact head check results before merge.

**Still required before live release:** approve operational API/data owner, real identity and SSO, real customer authority/address matching, authoritative asset/room/workspace matching, bulk import and staff evidence workflows, approved pricing and product releases, private document upload/scanning, actual booking reservation, approved agreement and payment reconciliation, lifecycle recovery/expiry/variation handling, durable notifications, authoritative activation and portal handover; implement backend and run full hosted integration, security and accessibility acceptance. The local lab verifies orchestration, not these external systems.

# ONB-001 — Cloud Run Onboarding Portal

The [unified production guide](UNIFIED_PRODUCTION.md) governs the consolidated release. This document records the original workstream.

> Historical initial foundation. For the enhanced workflow, local persistent synthetic API and assessment workspace, see [ONB-002–004 operational guide](ONBOARDING_OPERATIONAL_GUIDE.md). The hosted preview and infrastructure safeguards remain in force.

Status: implemented planning interface; proposed operational migration. Reviewed baseline: main 4b3b28a051702a32228640ba00a56827d88cd75c. Source of prior design: six-category onboarding specification and former Cloudflare foundation in info-rbp/proinspect. This repository is the new source of truth for the website and onboarding foundation; do not copy old Worker resource IDs, secrets or databases.

## Repository assessment and decision

The existing app is React Router SSR in apps/marketing with a portable Node HTTP adapter, locked pnpm, root Dockerfile, manual approval-controlled Google Cloud marketing release, private staging/production profiles and Terraform for marketing identities. It has no operational user, property, booking, payment or SQL implementation. packages/database/context.ts is request context only. Existing public catalogue and retirement policies remain in force. Editorial publication is not operational permission. The previously deployed Cloudflare Worker uses D1 and a Worker Service Binding; neither exists in Cloud Run.

Establish apps/onboarding as a separate Node 22 service. Its initial dependency-free HTML/module/CSS implementation contains an accessible responsive journey shell, six versioned flows, field validation, conditional Residential registration and occupant-only branches, previous/next navigation and review. It retains only general choices in browser memory, has no form submission endpoint, no real identity or address inputs, no upload/payment/approval action, no local storage or persistence. Refresh clears progress. This is not a full onboarding engine; no fictitious customer IDs or success receipts. Future implementation can adopt the existing React Router conventions when server-side authenticated forms and draft persistence are approved.

## Entry and service release

- Marketing local/staging optional ONBOARDING_ORIGIN is a validated distinct bare origin. Footer link is absent by default. /onboarding?sector=residential|commercial|co-living|co-working|construction|subscriptions redirects to the fixed corresponding path; no arbitrary return URL or additional query is forwarded. Production route remains 404 and production config rejects the preview origin.
- Existing marketing sitemap, Contact Us, leasing, service gates and deploy workflow are unchanged. No public onboarding launch.
- New service APP_ENV must be local/staging; hosted local mode and production origins rejected; BUILD_SHA required in hosted staging. MARKETING_ORIGIN optional for Contact Us, PLATFORM_ORIGIN optional for existing sign-in. Neither establishes identity or transfers draft values. No generic HTTP proxy, token transfer, cross-origin credentials or live payment.
- Invitation-only access remains invitation-only; the preview cannot consume a token. Commercial, Co-Working, Construction, non-approved subscriptions are discovery concepts; Co-Living proposals require assessment and independent approval. Do not re-enable any previously retired operational path.

## Cloud Run compatibility

| Worker resource | New implementation / target |
|---|---|
| fetch handler / Wrangler | Node HTTP server with PORT and 0.0.0.0; separate non-root linux/amd64 Docker image |
| D1 / direct DB binding | No DB in onboarding yet; approved operational API owns records. Existing Cloudflare data remains authoritative until a separately rehearsed migration. Proposed Cloud SQL PostgreSQL behind operational backend |
| Service Binding | Narrow versioned HTTPS API; private Cloud Run IAM ID tokens for machine access, explicit end-user identity and scoped auth; external platform signed gateway only after approval |
| R2 and scanner | Existing authorised upload/scanner contract initially; private GCS and separate scanner when migrated |
| Durable Object scheduler | Authoritative reservation endpoint; transactional exclusion/idempotency in backend; never container memory |
| Queue/cron | Durable outbox and Cloud Tasks/Pub/Sub or Cloud Run jobs as appropriate |
| Secrets | Secret Manager, scoped runtime identity; no source secrets |
| Session cookie | Approved identity provider, host-only session, single-use destination-bound code for cross-app handover; no parent-domain cookie by default |

Cloud Run docs: https://docs.cloud.google.com/run/docs/container-contract and https://docs.cloud.google.com/run/docs/authenticating/service-to-service

## Operational integration contract to implement before activation

Use typed versioned operations, deny-by-default auth, explicit client/property scope, idempotency keys, optimistic draft version, validation, audit and safe errors. Proposed endpoints are not existing routes:
- GET /v1/onboarding/catalogue?sector=... approved offerings, eligibility and release flags.
- POST /v1/onboarding/applications, GET /v1/onboarding/applications/:id, PATCH .../steps/:step, POST .../submit (authenticated applicant; immutable workflow version and owner).
- POST .../documents/authorise-upload (restricted grants, scan clearance, retention).
- GET .../proposal, POST .../agreement-acceptance, POST .../checkout (server-calculated approved price/terms snapshot; provider webhook only changes payment state).
- POST .../activate (authorised backend only, prerequisites, idempotent writes and outbox).
- GET .../destination (allowlisted Client or Tenant Portal only after relationship approval).
- Staff-only review, request-information, decision, proposal issue and mobilisation commands in existing/future admin application.

Existing operational schema in prior Cloudflare platform includes users, sessions, clients, client_memberships, properties, client_property_links, organisation_applications, residential_property_profiles, co_living_onboarding_projects and related proposals/decisions, v2_engagements, v2_capital_projects, subscriptions, residential_subscription_contracts, legal_acceptance_receipts, bookings and payments. Names are legacy inventory, not tables in this repository or Cloud SQL. Confirm authority and map at migration time; do not create a parallel customer database. Application orchestration links to authoritative records; do not auto-create grants from user-supplied identifiers. A real migration needs an approved schema, lineage, reconciliation, retention, backups, idempotency and cross-tenant tests.

## Local verification

    pnpm dev:onboarding
    pnpm test:onboarding
    pnpm check
    docker build --platform linux/amd64 -f apps/onboarding/Dockerfile -t proinspect-onboarding:local .
    docker run --rm -p 8081:8080 -e APP_ENV=local -e APP_ORIGIN=http://127.0.0.1:8081 proinspect-onboarding:local

Marketing local preview: set ONBOARDING_ORIGIN=http://127.0.0.1:8081 when starting marketing on port 5174; set MARKETING_ORIGIN=http://127.0.0.1:5174 when starting onboarding if a contact handover is needed. Confirm /onboarding?sector=co-living redirects to /co-living; unknown sector 400; no arbitrary destination or data forwarding. The existing local Playwright suite includes separate onboarding browser tests for all six journeys, mobile overflow, review, refresh reset, invitation-only branching, and no mutation requests. Check desktop and keyboard accessibility during visual acceptance. Health at /api/health reports source/environment and explicitly transactionsEnabled=false.

## Private Google Cloud staging release (not provisioned)

Profile deploy/cloud-run/onboarding-staging.json is a proposed private service, Sydney region, scale-to-zero, separate runtime service identity with no DB/storage permissions. Do not use marketing deployer or runtime identities. The existing marketing release workflow does not deploy this service. Create/approve onboarding Artifact Registry and dedicated private runtime identity, least-privilege build/deploy identities, environment/project and Cloud Build trigger explicitly selecting cloudbuild.onboarding.yaml. The build-only config tests in the Docker build and pushes a uniquely tagged image to the explicitly selected registry; no service creation or deployment. Resolve and retain exact digest/source evidence; use that digest to deploy only after review.

Example (operator supplies approved values; no production deployment path):
    gcloud run deploy proinspect-onboarding-staging --project="$ONBOARDING_STAGING_PROJECT" --region=australia-southeast1 --image="$ACCEPTED_IMAGE_DIGEST_REF" --service-account="$ONBOARDING_RUNTIME_SA" --port=8080 --cpu=1 --memory=512Mi --min-instances=0 --max-instances=3 --concurrency=40 --timeout=60s --ingress=all --no-allow-unauthenticated --invoker-iam-check --set-env-vars="APP_ENV=staging,APP_ORIGIN=$ONBOARDING_STAGING_ORIGIN,BUILD_SHA=$ACCEPTED_SOURCE_SHA"

Use a verified distinct staging URL, then set optional staging handoff origins only after acceptance. Require Cloud Run invoker IAM and verify no allUsers/allAuthenticatedUsers at service or inherited level. Noindex is not authentication. Verify unauthenticated health denied and authenticated health returns exact source; run browser acceptance privately. A private marketing-to-onboarding browser handover needs an authorised reviewer route (e.g. approved IAP/private proxy); do not expose service by disabling IAM. Keep existing marketing trigger/profile untouched. No Terraform apply, production cutover, domain or infrastructure changes are authorised here.

## Acceptance backlog

Approve design and runtime; connect operational staging API and customer identity; implement persisted/versioned drafts, explicit authority reviews, staff workflows, signed documents, booking and payments; run full hosted security, integration, accessibility and rollback acceptance. Public activation requires separate approval and authorised production infrastructure.

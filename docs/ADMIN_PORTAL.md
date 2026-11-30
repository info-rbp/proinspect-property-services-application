# ADM-001 — ProInspect Admin Portal

The [unified production guide](UNIFIED_PRODUCTION.md) governs the consolidated release. This document records the original workstream.
Status: standalone synthetic design and workflow implementation; not production-ready.
Base: main 4b3b28a051702a32228640ba00a56827d88cd75c. The onboarding planning branch is feature/cloud-run-onboarding-portal (47269bd9c48339d7f94d792c228d166fde032099). It is not merged by this branch. No tenant/client operational apps or operational database are present in this repository's main.
## Design
Original implementation inspired by Frappe Helpdesk agent queues, conversation, details sidebar, assignments, tags, suggested replies and dashboards. No Frappe source or dependency. Shared ProInspect navy #203440, teal #076c78, off-white #f5f7f7; responsive navigation, visible context, labelled fields, keyboard focus, status text, empty states. Desktop inbox expands to queue/conversation/details at 1500px; smaller screens stack. Today, Inbox, Schedule, Work Orders, Reports, Clients & Properties, Finance, More tools.
## Implemented demonstration
- Today: derived counts, urgent queues, allocation, appointments, QA.
- Inbox: tenant/client/public/staff sample intake, queue filters, property and team scoping, tags, status transitions, assignment, public reply and internal note, customer-visible thread preview, related records.
- Onboarding: ten synthetic review cases including all six onboarding planning sectors plus resident, strata, staff and owner pathways. Checklists and clarification, no identity or grants.
- Work orders: draft from eligible request; no duplicate draft; scope and authority review; maintenance cost proposal and evidenced approval before scheduling; one-hour sample team/property conflict checks; delivery stages and linked outcome report.
- Reports: QA checklist then illustrative version and recipient-grant review; no real documents.
- Clients & Properties: linked synthetic portfolio, tenancy, work and report registers.
- Finance: illustrative quote decision evidence, approval/decline/clarification, invoice reconciliation review, no charges.
- More tools: role demonstration, draft routing/response targets, sample catalogue, knowledge articles, local audit history. No actual SLA, automatic routing, legal certification, staff provisioning or payment provider.
## Local execution
```sh
pnpm dev:admin
pnpm test:admin
docker build --platform linux/amd64 -f apps/admin/Dockerfile -t proinspect-admin:local .
docker run --rm -p 127.0.0.1:8082:8080 -e APP_ENV=staging -e BUILD_SHA=$(git rev-parse HEAD) -e ADMIN_PRIVATE_PREVIEW=true proinspect-admin:local
```
Local Node service: http://127.0.0.1:8082. In-memory browser state resets on reload. Role selector is not authentication; synthetic data only. The server has GET/HEAD allowlisted paths and no mutation endpoints. No localStorage, network writes, uploads, real notifications or database connection.
## Operational integration gates
The following are proposed contracts, not available endpoints. Use the existing authoritative operational backend until a separately reviewed migration to Cloud SQL PostgreSQL. Never copy old D1 IDs or create competing customer tables. Align with docs/GOOGLE_CLOUD_ARCHITECTURE.md and the onboarding branch's ONBOARDING_CLOUD_RUN.md.
| Module | Proposed versioned backend operations |
| --- | --- |
| Identity | GET /v1/me; server-derived staff role and explicit resource grants |
| Inbox | GET /v1/requests; GET /v1/requests/:id; PATCH /v1/requests/:id; POST /v1/requests/:id/comments |
| Onboarding | GET /v1/admin/onboarding; POST /v1/admin/onboarding/:id/review; separate approval and activation commands |
| Work | POST /v1/requests/:id/work-order-draft; POST /v1/work-orders/:id/review; reservation through authoritative scheduler |
| Reports | POST /v1/reports/:id/review; POST /v1/reports/:id/issue; private document grants, scanned evidence and immutable versions |
| Finance | POST /v1/approvals/:id/decision; reconciliation against provider-confirmed events |
| Clients | GET /v1/clients; GET /v1/properties/:id; authorised relationships and tenancies |
| Configuration | versioned authorised catalogue, routing, SLA, staff delegation and append-only audit |
Every protected operation needs verified end-user session, staff entitlement and resource-level authorization, default deny, validated fields, optimistic version, idempotency, transaction/outbox, redaction and audit. Machine IAM identity is not end-user identity. Tenant/client reads must exclude internal notes and private case data server-side. Approval evidence must be authoritative, not checkbox attestations. Appointment conflicts, report issuance, onboarding grants and payment reconciliation must be enforced by the authoritative backend. Existing legal, commercial, service and invitation restrictions remain. Confidential cases remain disabled until separately approved. No cross-domain cookies or copied secrets.
## Release
Standalone non-root Node 22 container. cloudbuild.admin.yaml is build-only. Proposed private Sydney Cloud Run staging profile; no production profile or auto-deployment. Deploy only after approved GCP project, service identity, invoker IAM (no allUsers/allAuthenticatedUsers, invoker check enabled), synthetic data, immutable digest and exact revision acceptance. ADMIN_PRIVATE_PREVIEW is a configuration guard, not access control. Verify unauthenticated invocation denial, browser acceptance, independent role sign-ins after integration, backup/restore for real data, and owner approval. Do not deploy to the existing public marketing service or change its DNS, release workflow or credentials.
## Acceptance
Model and HTTP tests are included. Browser tests require Chromium and must be executed before hosted acceptance. Production activation remains blocked pending shared operational backend and identity, provider integrations, scoped document storage/scanner, secure staff permissions, persistent audit and release approval.

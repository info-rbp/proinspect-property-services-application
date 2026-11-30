# Tenant Portal — functional development release

The [unified production guide](UNIFIED_PRODUCTION.md) governs the consolidated release. This document records the original workstream.
**Branch:** Tenant-Portal. **Architecture:** independent Node.js operational app in this repository; no modifications to marketing routes or deployment. Original interface derived from the prior ProInspect Tenant/Admin mockup and [portal visual contract](https://github.com/info-rbp/proinspect/blob/main/docs/PORTALS.md); native forms use this repository's navy, teal and off-white tokens. Frappe customer ticket and agent inbox patterns are design inspiration only; no Frappe code or runtime dependency.

## Run locally
Node 22.22.x. From repository root:
```sh
pnpm dev:tenant
# Separate terminal, same repository:
pnpm tenant:invite tenant-a
pnpm tenant:invite admin-a
pnpm tenant:invite tenant-b
```
Open http://127.0.0.1:5175. Sign in using the generated one-time code (15-minute expiry). Use separate browser profiles to operate simultaneously as tenant and admin. No default credentials, role switch or self-registration. Sign out before using a new invitation in the same profile. All records are synthetic. Local persistent SQLite is stored in ignored .tenant-local/; never store actual tenancy data. Test via pnpm test:tenant. No new dependencies or lockfile changes.

## Functional coverage
- My Requests landing, active/action-required/completed counts, search, status filters, tenancy context, actionable empty state.
- Five categories: Maintenance & repairs, Inspection, Tenancy enquiry, Documents & reports, Other assistance. Category-specific subtypes, fields, contact/access preferences, urgency and validation. Form has an explicit choose-type action to avoid requiring JavaScript. Confirmed persistence and duplicate submission protection.
- Five visible statuses and server-enforced transitions. Chronological replies; tenant only sees their own records and customer-visible messages. Completed records and historical tenancies read-only for tenant changes.
- Staff inbox, unassigned/support/action/completed queues, assignment, priority, status, public reply and internal note, staff-only audit history.
- Real local file uploads (PNG/JPEG/PDF signature validation, max 10 MB and 10 attachments), private quarantined BLOBs, manual recorded local review and release/reject; authorised download only after release. Signature checking is not virus scanning. No production file release.
- Read-only authorised tenancy facts, scoped issued-document grants, help/urgent guidance, sign-out. Invitation redemption is one-time, hashed, expiry-checked; opaque server session and CSRF/origin checks. All routes verify role/record/membership. Local work-order record is idempotent, staff-approved and never dispatches a contractor.
- Persistent notification outbox records receipt, triage, customer reply and status changes. Delivery is disabled; no emails, SMS or external calls.
- Node integration tests exercise the actual handlers and SQLite state, including unauthenticated access, cross-tenant records, internal note exclusion, forgery, expired/replayed invitations, attachments, work order and persistence.

## Production integration gates
This is a functional local vertical slice, not a deployed service. The target repository's governing Google Cloud architecture uses a single operational relational authority (Cloud SQL PostgreSQL), approved identity provider/SSO, IAM and private object storage. The marketing app must not get operational DB access. Local SQLite is a synthetic test adapter only; do not migrate it to production or create a competing customer database. Before launch inventory existing authoritative properties, tenancy memberships, request/comment IDs, status mappings, issued-document grants, historical access, approval and work-order rules. Implement approved PostgreSQL/Core API adapter with row scoping, durable transactions, migration/recovery and outbox delivery. Connect existing invitation/identity authority (staff MFA, revocation and account recovery), secure hosted session/CSRF/rate limit design and verified property contacts. Replace BLOB adapter with private Cloud Storage and approved scanner/quarantine service; implement notification provider and actual operational work-order handoff. Preserve statutory forms, inspection appointments, condition reports, tenancy bonds and past tenancy entitlements through authorised integration, not simulated legal workflows. Add private Cloud Run service and immutable release evidence only after approval. Local server rejects Cloud Run and non-local APP_ENV. No production credentials, bindings, DNS, Cloudflare, Cloud Run or marketing publication changes.

## UI and acceptance additions

Admin detail includes a responsive adjacent ticket inbox on wider screens. Both roles have a read-only account page and explicit sign-out. Browser checks exercise the real local server adapter from separate 320px tenant and desktop administrator browser contexts, including status, message visibility and an automated accessibility scan. Run `pnpm exec playwright install chromium` then `pnpm test:tenant:browser`; full CI includes the browser test. Automated accessibility checks are not a substitute for human assistive-technology review.

## Priority 0 / Priority 1 upgrade

See [Tenant Portal release contract](TENANT_PORTAL_RELEASE_CONTRACT.md) for the enhanced workflow, staged integration adapters, verified service requirements, and launch gates. The local runtime remains synthetic and local only.

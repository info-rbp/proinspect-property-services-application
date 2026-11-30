# Architecture, repository inventory and decision record

## 1. Verified source baseline
Current repository main at 4b3b28a051702a32228640ba00a56827d88cd75c contains one deployable application, apps/marketing, Node 22.22.x/pnpm 10.17.1, React Router, a Linux container and Google Cloud deployment profiles. No operational database migrations, Stripe adapter, private portal routes or money movement services were present in that tree. packages/database/context.ts is a portable request context, not a database. apps/marketing/server/config.mjs deliberately limits available environment variables and requires a distinct PLATFORM_ORIGIN. apps/marketing/app/routes/platform-handoff.tsx allowlists /client, /signin, /open-home/check-in and /rental-application/recover. No arbitrary return URLs. The public listing and enquiry gateways are constrained. Do not add Stripe credentials, database bindings, Checkout POSTs, private API or webhook processing to this application.

Public source facts:
- packages/marketing/public-sitemap-v2.ts: 271 public entries; publication does not activate operational services.
- packages/service-catalogue/index.ts: stable service identity, unapproved prices are not imported as chargeable rates.
- packages/domain/index.ts: landlord/property-manager/strata-manager/commercial client workspaces, tenant tenancy scope, commercial-occupant occupancy scope, staff scope; these are presentation/domain vocabulary, not permissions.
- packages/domain/residential-policy.ts: residential-all-inclusive-weekly-2026-11, 5000 cents ex GST, 5500 inc GST, weekly per property, 24 months, 60 days notice. Historical grants retained.
- packages/marketing/pricing-publication.ts: commercial approval false.
- packages/marketing/rebuild-subscriptions.ts: five editorial concepts, not Stripe products or entitlements.
- .github/workflows/verify.yml: typecheck, tests, build, browser and container checks, Terraform validation; do not weaken.
- docs/GOOGLE_CLOUD_ARCHITECTURE.md: portable services, Cloud Run, Cloud SQL PostgreSQL for operational records, separate projects and secrets, immutable digest promotion.
- docs/IMPORT_MANIFEST.json: source info-rbp/proinspect at 989d77cbf93a7dee2837022ba705cdfc6642a9d5. Historical Cloudflare implementation is not the new hosting model.

## 2. Original operational source review (pinned import source, not live state)
At https://github.com/info-rbp/proinspect/tree/989d77cbf93a7dee2837022ba705cdfc6642a9d5 :
| Existing path | Treatment |
|---|---|
| packages/finance/rent-routing.ts | Retain agency_trust_external, landlord_direct_external and landlord_connect_candidate. No movement permitted. |
| packages/finance/connect-policy.ts | Sandbox onboarding for eligible self-managed landlords; charges/payouts enabled by provider do not equal legal approval. |
| packages/finance/stripe-sandbox-policy.ts | Account identity, key/mode and restricted portal feature checks. |
| packages/finance/friday-billing.ts | Friday 9 AM AWST billing anchor; verify accepted contract before use. |
| apps/platform/worker/features/stripe-client.server.ts | Existing API version, fixed provider host, scoped paths, timeout, idempotency, invoice-payment pagination. Adapt to Node service; do not copy Worker Env or D1 bindings. |
| apps/platform/worker/features/residential-live-stripe.server.ts; stripe-billing.server.ts; stripe-risk.server.ts | Inventory exact deployed behavior, migrate existing subscriptions and risk holds; no claim of live activation. |
| apps/platform/worker/features/billing-accounts.server.ts; payment-lifecycle.server.ts; finance.server.ts; finance-reviews.server.ts; contractor-payments.server.ts | Preserve source ownership and reviewed finance workflows; full implementation audit before migration. |
| apps/platform/app/routes/billing.tsx; finance.tsx; finance-reviews.tsx; contractor-payments.tsx; stripe-subscribe.tsx | Reference existing UI/authorization, not route copies into marketing. |
| database/migrations/0018_wa_bonds.sql | Separate statutory bond register. |
| database/migrations/0027_stripe_billing.sql; 0028_contractor_payment_choices.sql | Inventory provider records and contractor choices. |
| database/migrations/0031_wa_rent_and_restricted_review.sql; 0032_rent_connect_sandbox.sql | Immutable proposals/external evidence, independent review, sandbox references. |
| database/migrations/0036_payment_attempts_and_reconciliation.sql | One active payment attempt, immutable snapshot, refund/dispute observations, reconciliation exceptions. |
| database/migrations/0037_billing_accounts_and_invoices.sql | Scoped billing accounts, independent invoice finalization and immutable snapshot. |
| database/migrations/0047_residential_paid_subscription_enrollments.sql; 0053_account_first_free_registration.sql | Preserve paid enrollments and grandfathered grants; free account creates no billing. |
| database/migrations/0063_residential_weekly_contracts.sql | Versioned weekly terms and cancellation request/review. |
| database/migrations/0064_direct_inspection_booking_cash_terms.sql | Candidate prices, separate approved credit terms, service-completion invoice preparation. |
| docs/STAGE1_ACCOUNT_FIRST_LIVE_STRIPE_2026-11-08.md | Historical live account, expired GST registration, unapproved tax code, disabled webhook, absent secret bindings and activation blockers as of that record. Reverify securely; no production claims. |
| docs/STRIPE_SANDBOX_IMPLEMENTATION_STATUS_20261025.md | Historical sandbox product mapping, old prices and tax status; do not seed into production. |
| docs/SUBSCRIPTION_WORKBOOK_RECONCILIATION_2026-11-16.md | Conflicting older monthly proposals; current weekly editorial proposal is not permission to migrate any accepted plan. |

The old sandbox documentation had $30/week Residential and $250/month Commercial; the November 16 workbook reconciliation had $20/$150 monthly Residential variants and $150 monthly Commercial. Current new repository weekly proposal is $50 ex GST. Maintain explicit historical price IDs and contract versions; do not treat any of these as interchangeable. Historical live Stripe account identifiers/configuration belong in private environment inventory, not new public documentation or code.

Project history provided: design-guide refactor, accessibility and release checks, older Cloudflare deployment; private workspaces retain functional layouts. Current repo supersedes historical hosting details. Current conversation supplies two funds-flow diagrams, separate Client Portal, Tenant and Admin payment requirements. Other project chats not available in the retrieved export; do not claim review of inaccessible conversations.

## 3. Target logical system
```mermaid
flowchart TD
  M[Public marketing] -->|Approved handoff only| C[Client Portal]
  M -->|Approved handoff only| T[Tenant Portal]
  C --> O[Operational identity and relationship authority]
  T --> O
  A[Admin Portal] --> O
  O --> F[Bounded payments and billing service]
  F --> D[(Operational finance schema)]
  F --> S[Stripe APIs]
  S --> W[Public signature-verified webhook ingress]
  W --> D
  D --> Q[Durable outbox and tasks]
  Q --> F
  F --> X[Accounting reconciliation and approved treasury]
```
Client, Tenant and Admin are separate application experiences and may be separate deployments. Identity and authorization remain authoritative in the operational core; finance has its own schema ownership, never marketing DB access. Prefer bounded module in core until independent service necessity is proven; if split, use private IAM-authenticated Cloud Run service, explicit contracts and service identities. A narrowly scoped publicly reachable webhook ingress accepts only signed provider traffic; it cannot expose admin APIs. Queue consumers use authenticated targets; durable state survives container restarts. Store no raw card or bank details. Stripe is processor, operational core owns contracts/relationships, finance owns obligations/ledger, accounting owns approved journal posting, bank statements prove deposits. No duplicated competing ledgers across portals.

## 4. Decisions
| Decision | Recommendation | Status |
|---|---|---|
| Deployment | Cloud Run, Australian region initially Sydney; operational staging/production separate from marketing | Proposed in governing architecture |
| Database | Cloud SQL PostgreSQL, domain-owned schema, atomic transactions, PITR | Proposed; no instance or migration created |
| Stripe topology | Existing services merchant preserved; evaluate separate approved rent Connect platform and distinct payout accounts | Unapproved; verify account eligibility, cost and liability |
| Rent charge model | Agency trust external, self-managed landlord external by default; direct/destination/separate charges evaluated only after approval | Blocked |
| Fee | 200 basis points + 50 cents, paid by landlord, GST basis TBD | Planning only |
| Commission | Agreement-based accrual; AP by default, Connect only if approved/eligible | Unapproved |
| GST reserve | Separate ledger liability and bank treasury transfer | Unapproved banking process |
| Portal | Hosted Billing Portal, embedded Connect components only for verified payees | Proposed, restricted |
| Identity, API origins, accounting integration, RPO/RTO, data retention | Inventory and owner decision | Open |
| Live release | Exact digest, separate approvals, no automatic activation | Mandatory |

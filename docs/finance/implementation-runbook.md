# Stripe and Google Cloud implementation runbook

Status: target design; no cloud resources or Stripe configuration changed. No credentials in repository. No payment service deployed. Use separate operational repository/workstream with this contract as reviewed baseline.

## 1. Provider account inventory and setup
Record in private inventory (not public GitHub): merchant legal entity, country, currency, Stripe platform account/mode, connected account controller configuration, charge model, fee payer and liability, payout bank/settlement schedule, customer/mandate/product/price/portal/webhook IDs, pinned API versions, tax registration and classifications, restricted key permissions, ownership and approval. Review live and sandbox separately through read-only provider access. Historical account/price and disabled webhook details in original source are not current verification. Confirm provider account using GET /v1/account and expected mode/key restrictions; check price/product/tax/portal in corresponding scope. Do not create duplicates or rotate live credentials as part of source changes. Existing mandate portability requires provider approval; obtain new consent if migration cannot preserve valid authorization.

Proposed topology: preserve current services merchant/account for approved subscriptions and one-off services. Evaluate separate rental Connect platform/settlement bank account to isolate ledger and commercial income; Stripe and finance approval required. Separate test environment/accounts; same currency does not imply category-specific payout routing in one Stripe account. GST reserve is bank treasury process. No live account creation, new products, payment, refund, transfer, payout or tax-registration change from guide.

## 2. Cloud Run deployment pattern
- Operational staging/production projects distinct from marketing and each other; use Sydney subject to approval. Provision private Cloud SQL PostgreSQL with backups/PITR, restore drill, least-privilege schema roles, private networking where appropriate, connection pooling and controlled concurrency. No marketing DB grant.
- Deploy finance bounded module initially or independently justified private service; runtime service identity accesses only its named secrets and DB role. Separate webhook ingress with limited insert permissions, raw-body size/time limits and signature verification; only route public required callbacks. Separate worker identity consumes Cloud Tasks, scheduler and reconciliation jobs. Use authenticated task target; never rely on in-process timers or execution after HTTP response.
- Secret Manager values injected at runtime using version references. Use separate restricted keys for read, collection and payout capabilities when approved; rotate endpoint secrets with bounded overlap; never mount live keys in staging. Public marketing retains no Stripe secret, no Cloud SQL connection. No secrets in GitHub logs, Terraform state, browser, build args or metadata. Publishable keys only in approved authenticated payment UI.
- GitHub WIF and least-privilege deploy identities restricted to exact repository/workflow/environment; build Node 22.22.x lockfile, immutable Artifact Registry digest; staging tests then production candidate with no traffic, explicit approval and promotion. Protect branches/environments independently; do not weaken existing verify.yml. Cloud Armor/rate limits where appropriate, TLS, private ingress for internal APIs, no broad CORS. Budget/alerts, structured logs with correlation IDs only, no raw provider payloads/PII in logs. Separate authorized encrypted webhook evidence retention.
- Terraform proposed modules in operational repo: service identities, secrets metadata (no secret values), Cloud SQL, private service, public webhook ingress, queues, scheduler, monitoring, backup and environment bindings. No Terraform changes in marketing repository. Review plans and cost before apply.

## 3. Operational configuration contract (proposed, not active environment variables)
| Variable | Requirement |
|---|---|
| APP_ENV | local/staging/production, production never uses local |
| BUILD_SHA | exact accepted source |
| FINANCE_API_ORIGIN, CLIENT_PORTAL_ORIGIN, TENANT_PORTAL_ORIGIN, ADMIN_PORTAL_ORIGIN | explicit distinct trusted origins |
| STRIPE_MODE | test or live; environment mapping enforced |
| STRIPE_SERVICES_ACCOUNT_ID, STRIPE_RENT_ACCOUNT_ID | allowlisted approved account refs; rent unset until approved |
| STRIPE_API_VERSION | explicit tested version; do not blindly use historical pinned version |
| STRIPE_SERVICES_KEY, STRIPE_RENT_KEY | Secret Manager only, scoped and separate |
| STRIPE_SERVICES_WEBHOOK_SECRET, STRIPE_CONNECT_WEBHOOK_SECRET | endpoint-specific Secret Manager refs |
| STRIPE_CLIENT_PORTAL_CONFIG, STRIPE_TENANT_PORTAL_CONFIG | account/mode-specific verified configurations |
| FINANCE_COLLECTION_ENABLED, FINANCE_RENT_ENABLED, FINANCE_CONNECT_ENABLED, FINANCE_SUBSCRIPTIONS_ENABLED, FINANCE_REFUNDS_ENABLED, FINANCE_TRANSFERS_ENABLED, FINANCE_COMMISSIONS_ENABLED | all default false, independent capability gates; no general override |
| FINANCE_APPROVAL_REF | immutable exact-source approval evidence per capability, not just an env string |
| DB_CONNECTION / QUEUE_TARGET | private operational identity and explicit target |
The new shared planning code hard-denies movement independent of any variable. A future runtime must require approved feature, exact scope, authority, account identity, legal/contract/tax approvals, risk/mandate and funds availability before action; separate gates for servicing existing obligations and acquisition. Missing config => 503, not fallback to another account or mode.

## 4. Provider adapter requirements
Official Node Stripe SDK pinned and locked in operational repo; explicit API version and endpoint/account context. Bounded timeouts, typed allowlisted operations; no arbitrary paths, URLs, provider account or key from browser. GET account verification and configuration readback before activation. Use Checkout and SetupIntent for eligible payment types; validate server-owned price/obligation. PaymentIntent and Charge, invoice payments object graph, balance transactions, transfers/payouts/refunds and disputes scoped by account/mode. Use actual API response and authoritative retrieve when necessary; do not assume invoice.payment_intent field or choose first invoice from payment mapping. Paginate boundedly and send ambiguous matches to review. Store stable provider refs and request correlation, no raw payment credentials.

Operation: durable command with exact snapshot, one active attempt per obligation/version (partial payment rules explicitly lock remaining amount), stable idempotency key, result provider ID; transactionally reserve before request, commit result, recover ambiguous timeouts by scoped lookup/reconciliation. Never create a new key to retry an uncertain operation; review once provider idempotency window may expire. Queue retry with exponential backoff/jitter and DLQ; no blind automatic retry of rejected debit/mandate.

## 5. Webhook design
Each endpoint maps to expected mode/platform account and secret; verify raw bytes using SDK constructEvent and bounded timestamp tolerance, reject mismatched environment/account/unknown Connect account. Never parse/re-serialize before signature validation. Store verified event key (mode, provider account, event ID) unique and durable before 2xx; duplicates no-op. If write fails return non-2xx for Stripe retry. Persist minimal evidence and outbox in same transaction. Worker validates expected object/ownership/currency/amount/state and retrieves authoritative provider object when order ambiguous. Distinct events can refer to same financial operation; business-effect deduplication independent of event ID. Monotonic state where appropriate, reversals explicit, never rely on event order or timestamps alone. No tenant credit on redirect or checkout.session.completed alone. Quarantine unknown types/mismatches; alert and reconcile. Replay only authenticated admin process with independent approval and same dedupe constraints.

| Event family | Required effect after reconciliation |
|---|---|
| setup_intent.succeeded, mandate.updated | record verified mandate and scope, revoke future scheduling when inactive |
| checkout.session.completed / async_payment_succeeded / async_payment_failed / expired | observe attempt; reconcile actual payment before credit |
| payment_intent.processing / succeeded / payment_failed / canceled | payment lifecycle, exact gross credit once |
| invoice.paid / payment_failed / finalized / voided | invoice state; confirm paid-through and accepted contract before entitlement |
| customer.subscription.created / updated / deleted | reconcile enrollment, no wildcard service grant |
| account.updated / capability.updated | onboarding/requirements, no legal activation |
| transfer.created / reversed | allocation settlement/reversal, not tenant credit |
| payout.paid / failed / canceled | settlement status; bank match separately |
| refund.created / updated / failed, charge.refunded | reconcile actual refund state and compensating journal |
| charge.dispute.created / updated / closed | risk hold, recovery and evidence; no duplicate reversals |
| balance.available | availability observation/reconciliation trigger |
Verify exact event names and schema for pinned provider API version and endpoint type, including Connect account events; subscribe only necessary events. Do not log secrets/signatures/raw payload.

## 6. Scheduling and operations
Durable scheduler derives due dates from authoritative tenancy and timezone; never infer Friday rent from subscription policy. Claim due work using transaction/unique occurrence, lease, retry and audit; evaluate mandate/contract/remaining balance and existing payment attempts each time. Friday 9 AM AWST legacy subscription anchor only for accepted version. Handle holidays/BECS notice and settlement timing explicitly. Cancellation prevents future jobs; already processing attempts require provider-state review. Daily reconciliation job obtains paginated balance transactions, charges, refunds, transfers, payouts and invoices in each scope and compares bank evidence; mismatches open exception with owner, age, evidence and independent resolution. Alert on queue lag, missing webhooks, mismatched account/mode, unauthorized attempts, duplicate effects, negative balances, settlement failures, reconciliation difference and stale backup. Runbook includes stop-new-collections switch, retain webhook and reconciliation during incident, isolate compromised key, verify outstanding attempts before re-enable; code rollback never deletes financial history.

## References for implementation verification
- https://docs.stripe.com/payments/au-becs-debit
- https://docs.stripe.com/connect/charges
- https://docs.stripe.com/connect/separate-charges-and-transfers
- https://docs.stripe.com/customer-management/integrate-customer-portal
- https://docs.stripe.com/connect/get-started-connect-embedded-components
- https://docs.stripe.com/webhooks
- https://docs.stripe.com/api/idempotent_requests
- https://docs.stripe.com/tax
- https://www.consumerprotection.wa.gov.au/paying-rent
- https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst
- https://cloud.google.com/run/docs/configuring/services/secrets
- https://cloud.google.com/sql/docs/postgres
Confirm current provider support and WA requirements before approved activation; reference links are not proof of account or legal approval.

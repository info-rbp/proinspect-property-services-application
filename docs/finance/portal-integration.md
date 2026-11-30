# Cross-portal finance design and API contract

## 1. Boundaries
Keep public site marketing-only. Existing /client and /signin handoff through validated PLATFORM_ORIGIN continues; don't create new payment links until destination host/path and operational authorization tested. Final hostnames, routing and identity provider pending approved domain register. Client, Tenant and Admin share canonical transaction IDs and read projections, not duplicated DBs or API keys. A role selector in UI does not grant scope. Every request checks identity, active relationship, object ownership, audience, current permissions, purpose and provider account/mode. Service-to-service IAM alone does not convey end-user rights. Avoid IDOR, cross-tenant data leakage, raw provider objects and query-string credentials. Staff MFA and step-up for high-risk actions.

## 2. Page register (proposed routes in separate applications, not current marketing routes)
| Client Portal page | Data/actions | Access |
|---|---|---|
| /finance | Income, upcoming settlement, subscriptions, service invoices | Authorized organization/property |
| /finance/rent | Gross rent, fees, property/tenancy statements, external/Stripe route | Assigned property, no tenant bank details |
| /finance/settlements | Pending/available/transferred/paid-out/failed, net and references | Payee scope |
| /finance/connected-account | Onboarding and provider requirements, bank changes | Authorized legal payee representative, step-up |
| /finance/subscriptions | Property enrollments, paid-through, approved allowances, contract/cancellation requests | Billing authority |
| /finance/invoices | Itemized service/agency invoices, receipts, dispute/request | Billing authority |
| /finance/payment-methods | Hosted Billing Portal for approved customer account | Billing authority |
| /finance/statements | Filter/export reconciled history | Assigned organization/property |
| /finance/referrals | Eligible/held/paid commissions and statements, if applicable | Referrer relationship |

| Tenant Portal page | Data/actions | Access |
|---|---|---|
| /payments | Rent due, paid-to, processing, arrears, next scheduled payment | Active tenancy relationship |
| /payments/rent | Obligations, allocations, joint/partial receipts, alternate fee-free instructions | Own tenancy and permitted shared facts |
| /payments/schedule | Contract schedule, upcoming debits, changes and notices | Own tenancy |
| /payments/direct-debit | Secure mandate setup/replace/revoke; masked bank reference | Payer only; no access to co-tenant payment method |
| /payments/pay | Authorized obligation selection, eligible amount/method | Payer and obligation relationship |
| /payments/bills | Itemized authorized utility/other charges, evidence, enquiry/dispute | Responsible payer |
| /payments/receipts | Gross rent receipts, ledger and downloadable statements | Authorized tenancy history |
| /payments/bond | Statutory bond details and verified lodgement status, no Stripe custody | Own tenancy |
| /payments/assistance | Payment arrangement request and secure communications | Own tenancy |

| Admin Portal section | Data/actions |
|---|---|
| /finance | Financial KPIs by business line, pending funds, exception queue, revenue vs custodial/external rent |
| /finance/rental-accounts | Search authorized property, tenancy, obligations, external evidence, mandate and schedule |
| /finance/transactions | Payment attempts, source refs, confirmed/review/failed, manual evidence review |
| /finance/charges | Itemized other charges, approved quotes, liabilities and payment types |
| /finance/settlements | Connect verification, availability, transfers/payouts, failure exceptions |
| /finance/billing | Products, prices, subscriptions, invoices, entitlements and contractual requests |
| /finance/referrals | Agreement rules, accruals, approvals and payout reconciliation |
| /finance/contractors | Existing payment choices, approvals and AP records |
| /finance/bonds | Statutory register and lodgement evidence |
| /finance/refunds-disputes | Request/review/approve, compensating journals, risk holds |
| /finance/reconciliation | Provider/bank matching, mismatches, evidence, close and exports |
| /finance/configuration | Versioned fee/payment/tax/jurisdiction policies, provider configuration status (never secrets) |
| /finance/audit | Immutable actor, reason, old/new reference, correlation and approvals |

Functional design: keep existing design tokens, compact tables, clear breadcrumb/filter/search, property/tenancy context, mobile stacked cards, accessible labels and focus, no color-only statuses. Include loading/empty/permission denied/stale data/provider unavailable states. Confirm amounts and recipient before any approved initiation; pending is never paid. Avoid marketing hero banners. All exports authenticated, expiring, scoped, redact unnecessary data. No fake balances. Notifications use secure portal links, no bank details or sensitive financial payloads in email.

## 3. Stripe interfaces
Client Billing Portal: hosted temporary sessions created server-side with correct Stripe account/customer/config and allowlisted return origin. No iframe or public login link by default. Validate provider configuration against explicit features and mode; unknown enabled features fail closed. Invoice history and payment method update permitted candidate; direct cancellation/update/pause disabled in new proposed config pending accepted contract rules. Never disable existing approved cancellation rights. Tenant candidate config read-only invoice history; mandate management is separate consent-specific flow. A landlord who is also service customer has distinct payer and payee contexts. Embedded Connect account management/payout components use scoped short-lived AccountSession client secret and authorized connected account; never expose secret API key; no generic Dashboard for staff. Account change requires representative verification, notification and risk review. Only approved components enabled; sandbox onboarding not live charge permission.

## 4. API design (proposed /v1/finance namespace; operational owner to approve)
| Method / route | Request | Result / controls |
|---|---|---|
| GET /overview | authorized workspace | audience-specific aggregate; asOf |
| GET /obligations | scope, cursor | paginated obligations, due dates and applied amounts |
| GET /transactions/:id | opaque internal ID | scoped projection; no provider PII |
| GET /statements | scope, date range, cursor | ledger/receipt refs |
| POST /checkout-sessions | obligation ID, approved amount choice/version, idempotency token | short-lived Stripe hosted URL only after eligibility |
| POST /mandates/setup | tenancy and payer scope | setup session; scope and mandate notice |
| POST /mandates/:id/revoke | reason, version | withdrawal record; scheduler stop |
| POST /billing/portal-sessions | authorized billing relationship | validated hosted URL |
| POST /connect/account-sessions | authorized payee, purpose | short-lived client secret; no logging/cache |
| GET /settlements | payee/property filter | status and actual allocations |
| POST /charges/requests | linked evidence, reason | pending review, not payment |
| POST /arrangements/requests | obligation, proposed terms | pending review |
| POST /refunds/requests | transaction, amount, reason | pending approval |
| POST /approvals/:id/decision | version, reason, step-up | independently authorized decision |
| POST /reconciliation/runs | approved scope/date | durable job ID |
| POST /webhooks/stripe/:endpointKey | raw bytes + signature | durable receipt only; separate ingress |

All mutations use server-calculated amount and account; validate schemas, CSRF for browser sessions, strict CORS, no arbitrary return URLs, rate limit, correlation IDs, optimistic version, idempotency and audit. Return 401 unauthenticated, 403/404 unauthorized according to resource disclosure policy, 409 conflict, 422 invalid, 503 disabled/unavailable; never return secrets or raw provider errors. Session responses no-store; no client-controlled provider customer/account IDs. Use opaque cursors and bounded page size. Use API versioning and consumer contract tests before changing fields. packages/finance/contracts.ts defines shared TypeScript projections and normalized feature policy; runtime validators, handlers, auth and storage remain implementation work.

## 5. Authorization
Tenant: own obligations and own payment methods; only authorized shared tenancy facts. Client owner/agency: only assigned properties/portfolio and authorized billing relationship; payee representative separately verified. Support: scoped read/enquiry only. Tenancy administrator: contractual obligations/schedules with authority, no arbitrary fund movement. Finance preparer: reconcile/propose, cannot approve own action. Finance approver: distinct eligible actor, thresholds/step-up/approval reference. System administrator: config/health, not money movement. Auditor: immutable read-only scoped access. Contractor/referrer: only own records. Permissions must be mapped to actual existing staff and workspace roles; do not assume new names grant authority. Recheck revoked memberships and terminated leases at action time.

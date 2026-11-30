# Migration, data integrity and acceptance standard

## 1. Operational data model (logical target, not executable migration)
Do not copy SQLite/D1 migrations into marketing or execute against PostgreSQL without reviewed translation. Operational core owns users, clients, properties, tenancies/occupancies, contracts, bookings, work orders and permissions. Reuse their stable IDs; finance domain owns financial records. If separated by service boundary, validate authoritative IDs and retain versioned snapshots; do not use cross-service direct DB writes.

| Entity | Required identity and controls |
|---|---|
| billing_accounts | billing relationship + provider account + mode unique; immutable mapped customer once set |
| connected_accounts | verified legal payee + platform account + mode; account ID unique per scope; requirements and approval separate |
| payment_mandates | payer, tenancy/contract scope, provider account/mode, masked method ref, consent/version/status/revoked timestamp; never raw bank details |
| rental_accounts / obligations | tenancy/property, versioned agreement, due period, currency, due amount; unique contractual occurrence |
| payment_schedules | schedule version, timezone, frequency, active dates, mandate ref; no duplicate occurrence |
| payment_attempts | immutable amount/currency/obligation/account snapshot, operation key unique, provider IDs, active-attempt uniqueness |
| payment_transactions | internal ID, type, provider scope/ref, gross, lifecycle, risk and settlement separately; external evidence distinguished |
| payment_allocations | receipt to obligation or unallocated credit; lock balances, no double allocation |
| fee_rules / payment_types / jurisdiction_rules | approved effective-dated versions, payer, tax basis, recipient, approval |
| charge_requests | evidence, legal responsibility, amount, dispute state, independent review |
| subscription_contracts / enrollments | property, accepted terms/price/version, paid-through, risk, grandfathered scope preserved |
| invoices / invoice_items | immutable approved snapshot, provider invoice ID scoped, payment graph, tax classification |
| commission_rules / accruals | agreement version, paid invoice, referrer, amount, hold/approval; unique effect |
| journal_headers / journal_lines | entity, currency, effect key, debit/credit cents, balanced posting, append-only, reversal link |
| transfers / payouts / balance_transactions | provider scope/ref unique, allocation linkage, actual fees, availability, bank matching |
| refund_observations / disputes | provider scope/ref, actual status, amount, reversal/hold reference |
| webhook_inbox / outbox | account+mode+event unique, verified timestamp, minimal evidence, durable retry and business-effect keys |
| approvals / exceptions | actor, scope, version, evidence, independent reviewer, timestamps, resolution |
| bond_records | statutory route, lodgement and reference, separate from ordinary revenue |
| reconciliation_runs / matches | scope, time range, source completeness, actual bank match, residuals, evidence |

PostgreSQL constraints: nonnegative integer cents (BIGINT or bounded INTEGER), supported currency, immutable snapshot fields, unique provider object composite key, unique operation/effect, one active attempt by partial unique index, no self-approval, foreign keys within owning domain, checked states. Journal post in transaction with deferred balance validation; no update/delete posted lines; compensating entries. Use SELECT FOR UPDATE or serializable/retry on obligation allocation and refund caps. RLS where appropriate, but API auth mandatory; per-service DB identities; no shared superuser. Additive migrations and compatibility views; schema version explicit. Data retention, encryption and deletion approved separately, financial audit preserved under applicable obligations.

## 2. Migration sequence
1. Freeze source inventory with exact repository refs, live deployment revision, database schema/version, provider accounts/mode, webhook URLs, feature flags, contract versions, secrets references and existing portal permissions. Original import snapshot is historical; separately inspect actual current operational repositories and live read-only Stripe before migration. Record unresolved account/tax/legal blockers.
2. Inventory D1 tables from 0018, 0027, 0028, 0031, 0032, 0036, 0037, 0047, 0053, 0063, 0064 and relevant later migrations; distinguish proposed/external evidence from real transactions. Preserve immutable original history, stable IDs, historical plan/price IDs, provider customer IDs, consent and paid-through. Do not infer payments from incomplete legacy evidence.
3. Rehearse additive PostgreSQL schema in isolated operational staging; translate constraints/triggers, use synthetic fixtures, verify journal balance, duplicate prevention and relationship scoping. Record row counts, deterministic field checksums, aggregate balances by currency/account, sample links and exceptions. Back up source, target PITR and restore rehearsal before migration. No production data in public repo.
4. Build provider adapter and shadow read/reconciliation with no money movement; compare source vs target, map unknown records into exception queue. Only one active scheduler/writer for each obligation. No dual debit, transfer, webhook side effect or entitlement update. Do not re-create customers/mandates merely because an app host changed.
5. Migrate existing subscription servicing before new acquisition, keep approved cancellation and invoices accessible. Verify actual provider configuration and current GST registration, product tax code, approved price, legal version and allowances. Conflicting historical prices require owner review; preserve executed terms.
6. Verify Client, Tenant and Admin integration in sandbox using scoped synthetic identities. Route public site only through approved operational handoffs. No live checkout, rental funds or new products in marketing.
7. Cutover: approved maintenance/collection freeze, drain/reconcile outstanding operations, final delta import, disable old scheduler before enable new, coordinated webhook endpoint transition (durable dedupe across replay), compare source and destination balances, confirm exact accepted build digest, human authorization and monitor. Keep old app read/servicing path where required; rollback routing and writer ownership deliberately. Rollback code does not undo posted payments or data; never delete ledger. Preserve migration artifacts and evidence.
8. Enable capabilities independently only after business/legal/accounting/security/operations/provider acceptance. Rent remains blocked until explicit approval of route and liability; bond separate statutory process. No deployment or merge implies commercial approval.

## 3. Acceptance matrix
| ID | Scenario | Expected result |
|---|---|---|
| F01 | AUD $650 rent candidate, fee 2%+$0.50 and illustrative $3.50 provider costs | tenant gross $650; owner $636.50; fee residual $10; balanced |
| F02 | Costs exceed proposed fee | explicit deficit; no tenant surcharge or unauthorized owner deduction |
| F03 | $110 taxable subscription, $10 GST, $20 commission, $3 illustrative costs | reserve $10; residual $77; balanced |
| F04 | Zero, negative, noninteger or excessive cents; unknown payment type | rejected |
| F05 | Agency-managed tenancy attempts Connect route | blocked; approved external trust process only |
| F06 | Provider account ready, legal approval missing | money movement denied |
| F07 | Pending/failed BECS, expired/revoked mandate | no credit/transfer; schedule and notices correct |
| F08 | Duplicate event and distinct events for same charge | one economic effect |
| F09 | Out-of-order events and ambiguous timeout | retrieve authoritative state; no second charge |
| F10 | Wrong Stripe mode/account/customer/currency/amount | quarantine; no ledger posting |
| F11 | Partial/joint payment and excess | one obligation credit; excess explicit; no cross-payer data leak |
| F12 | Manual rent evidence without independent reviewer | no applied receipt |
| F13 | Refund/dispute after owner settlement | compensating entries/risk hold; no duplicate reversal |
| F14 | Transfer or payout failure | settlement exception; tenant credit unchanged |
| F15 | Payout paid but bank not matched | bank reconciliation pending |
| F16 | Free signup/property creation | no Stripe customer/subscription; no automatic paid entitlement |
| F17 | Paid invoice + risk hold or unapproved service allowance | no unauthorized entitlement |
| F18 | Historical contract vs current proposal | preserved; no silent price conversion |
| F19 | Portal cross-user or co-tenant account ID injection | denied; no session creation |
| F20 | New or enabled unapproved portal feature | fail closed; preserve approved legacy cancellation servicing |
| F21 | Tenant tries change rent or cancel tenancy via Billing Portal | unavailable |
| F22 | Unauthorized utilities/bond/late fee | blocked |
| F23 | Finance preparer approves own refund or changes bank | blocked; independent review and audit |
| F24 | Referrer duplicate invoice or refunded invoice | one accrual/reversal; no unapproved payout |
| F25 | Secret exposure, raw card/bank data or PII in logs | none |
| F26 | Queue crash between receipt and processing | durable retry; exactly one effect |
| F27 | Database rollback/restore and cutover rehearsal | preserved history, no duplicate active writer |
| F28 | Marketing route/API/security regression | existing sitemap and gateways unchanged; no Stripe webhook/DB/key in marketing |
| F29 | Accessibility, responsive portal, failure/loading/empty states | usable and accurate role-specific financial view |
| F30 | Tax registration/classification/provider config unapproved | new acquisition blocked |

Current branch tests cover deterministic policy, arithmetic, scope keys, partial obligations, feature policy and current plan guard. The remaining scenarios require operational backend, sandbox, database and browser acceptance; do not mark them passed on the basis of documentation. Existing CI runs pnpm check and container/browser/Terraform validation; new test added to pnpm test. Exact Node version and dependency lock required for full suite. Verify main remains unchanged, review diff, retain CI results and owner approvals before final integration. No production activation, webhook configuration, migrations, cloud provisioning or payment operations performed.

## 4. Release decision record
Required evidence: exact source SHA and build digest; dependency/security checks; domain, database, contract and browser tests; signed legal funds flow and jurisdiction rules; verified Stripe account, API and mode; GST/tax approval; approved catalogue/contract/allowances; risk and treasury plan; reconciliation zero unexplained variance; backup/restore; independent approvers; rollback and incident owner. Capability-specific approval is separate from merge and deployment. Keep payment flags disabled if any evidence missing. Final push is a separate user-controlled action.

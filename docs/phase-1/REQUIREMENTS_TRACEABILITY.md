# Six-guide requirements reconciliation — Phase 1
Development only. Reviewed against Sprint-V.2's unified implementation (main d27d08a3), Sprint-V.3 baseline cbeaa5b and the acceptance work in this branch. This is a normalised functional requirements register: identical material repeated in the conversation archives is consolidated, historical findings are not automatically treated as current, and illustrative mockup records, obsolete Cloudflare/standalone deployment instructions and pricing examples are not binding. The source table numbers below are ordinal positions in each reattached Word document (header excluded for row counting). Individual workflow rules must still be refined and tested in their assigned phase; this register does not certify those future phases complete.

## Source inventory
| ID | Archive (30 November 2026) | SHA-256 of the reattached file |
| --- | --- | --- |
| PW | ProInspect Rebuild - V.2 - Public Website Guide.docx | 5955bd413a716faafef45e0a6f462bd28e372b86d39928dcd7b75ac06b00769f |
| ONB | ProInspect Rebuild. V.2 - Onboarding Portal Guide | 73491c779330f06fe2151e863c6b93ae54aac209158339b6e6c5c5568969255d |
| TP | ProInspect Rebuild - V.2. - Tenant Portal Guide.docx | 5d475e9f7909bf023cdce1c01971135e28daac53f5f8bee77d02a469e4ef1891 |
| CP | ProInspect Rebuild - V.2 - Client Portal Guide.docx | 11b444d1222fc91b36f3a4af51afc578cc6422620e1804e52669674d479a208d |
| AP | ProInspect Rebuild - V.2 - Admin Portal Guide | 90770063b0c4b23c84a14b4d9039cdbef5b5eff83b3c72f714236c68fcc545f4 |
| STR | ProInspect Rebuild - V.2 - Stripe Integration and Workflow Guide | c7964405aa97c9e88eaa73031ae292ef271291168d3f691f3854a15be77b578d |

Statuses: **Foundation** = implemented foundation, subject to Phase 1 acceptance; **Baseline** = retained existing capability, not a new Phase 1 claim; **Extend** = partial baseline, further work in assigned phase; **Deferred** = later development; **Decision** = unresolved commercial/scope choice; **External** = separate future hosted activation. A phase reference is the agreed work package ID or phase, not an assertion of completed features. The original 87-package roadmap remains the development scope.

## Shared foundation (all six sources)
| ID | Source locator | Requirement | Disposition and evidence | Work package |
| --- | --- | --- | --- | --- |
| F-01 | PW ch. 5–6,11; CP exchange 1; AP ch.1; ONB ch.1; TP ch.1; STR tables 31,40 | One authoritative shared data model, modular portal responsibilities, central backend | Foundation: unified Node/React Router + workspaces, PostgreSQL 001–005; older five-Worker/D1 design superseded | 1.01–1.02 |
| F-02 | PW ch.6; ONB tables 24–27; TP tables 25,37,40; STR tables 12,37 | Reproducible development, separation of environments, credential isolation, no unsafe public activation | Foundation: scripts/development/environment.mjs, isolation.mjs, foundation-verify.yml, CONFIGURATION.md | 1.01,1.07 |
| F-03 | CP exchange 1, tables 3–6; ONB tables 38,39; AP tables 19,30; TP table 25; STR tables 10,40 | Canonical customers, organisations, membership, property/asset hierarchy, portfolios, occupancy, shared records, finance references | Foundation: 003_foundation.sql and DATA_AND_IMPORTS.md; domain workflows remain later phases | 1.02 |
| F-04 | PW ch.13, STR table 40; CP table 29; ONB table 31; AP tables 36,38; TP table 25 | Migration mapping, reconcile and preserve historical records | Foundation: 004_imports.sql, importer.mjs, fixtures, import and upgrade tests; actual data migration excluded | 1.03 |
| F-05 | ONB tables 16,27,37,41; TP tables 22,25,32,37,40; AP tables 33,39; STR tables 12,26 | Verified identity, recovery, MFA, session revocation, explicit relationships, permission boundaries, independent decisions | Foundation: identity.mjs, account-access.mjs, provider.mjs, 005, access and browser tests; real IdP activation excluded | 1.04 |
| F-06 | PW table 1, appendix A; ONB tables 14–16; CP exchange 5; TP tables 3,22; AP tables 12–14,21 | Preserve public editorial system and distinct operational layouts; reusable forms, lists, record views, navigation, states, responsive/accessibility | Foundation: PUBLIC_WEBSITE_DESIGN_GUIDE, UNIFIED_APPLICATION_DESIGN_GUIDE, views.mjs, workspace.css, browser matrix | 1.05 |
| F-07 | ONB tables 27,39,41; TP tables 25,34,37,40; AP table 36; STR tables 11–12,37 | Private evidence, scan quarantine, reliable email, retries, leases, idempotency, signed financial events, test substitutes | Foundation: jobs.mjs, dev adapters, capture, integration tests; calendar/notification capture contract only | 1.06 |
| F-08 | PW table 65; ONB tables 40–41; TP table 40; AP table 33; STR tables 39–41 | Clean build, exact version, isolation, representative browser testing, database integrity and regression | Foundation: verify.yml, foundation-verify.yml, acceptance tests | 1.07,9 |
| F-09 | All archives' production dependency sections | Live database, cloud storage, IAM, network, deployment, real IdP, email/scanner, provider accounts and actual historical import | External: no changes in this programme; retain hosted activation checklist in UNIFIED_PRODUCTION.md | External |
 
## Public website (PW)
| ID | Source locator | Requirement | Disposition | Work package |
| --- | --- | --- | --- | --- |
| PW-01 | Table 1, appendix A | PT01 home; PT02 A–C division/help/discovery landing; PT03 A–C directories; PT04 A–B service/solution categories; PT05 A–C service six-banner/subscription/modular; PT06 A–C info/process/legal; PT07 A–C transaction/listing/auth; PT08 workspace | Baseline: public design guide and React Router; private pages governed separately | 1.05,8.08 |
| PW-02 | Ch.9–10, tables 45–63, appendix B | Preserve all 271 mapped sitemap entries across Home, Residential, Commercial, Co-Spaces, Maintenance, Construction, Modular, Tenants, Leasing, Subscriptions, Information, Contact; canonical redirects; restore flat header and landing subpage links | Baseline: public routes and marketing acceptance; 207 blocked routes were historical issue, not current outstanding list | 8.08,9.02 |
| PW-03 | Ch.1, appendix A; ch.10 table 64 | Preserve copy/layouts, PCR service pattern, legal/statutory references, nine modular design information pages; no premature price or transaction publication | Baseline; editorial corrections and unresolved commercial content excluded by current instruction | 1.05,8.08 |
| PW-04 | Ch.5,10, table 64 | Contact and general enquiry, fallback and secure routing | Extend: existing guarded gateway/email fallback; native records and routing deferred | 8.01 |
| PW-05 | Ch.10 table 64 | Co-Space and general discovery calls | Extend: enquiry links; booking/reschedule/follow-up deferred | 8.02 |
| PW-06 | Ch.5,10; ONB table 39 | Service/category deep links, enquiry or booking into correct onboarding | Extend: category handoff baseline; availability and confirmed reservation later | 8.03,4.01 |
| PW-07 | Ch.5,9–10; appendix B leasing | Native leasing search, listing details and publication, inspection/open-home registration and rental application/recovery/assessment | Deferred: legacy gateway remains | 8.04–8.07 |
| PW-08 | Table 65 | Website build, complete sitemap, canonical redirects, desktop/mobile navigation and safe restricted endpoints | Baseline regression; repeat exact source | 9.02,9.06,9.10 |
| PW-09 | Ch.5–8,11–13 | Node runtime; hosting configuration, load balancer, domain, API enablement, secrets, storage, service accounts | Foundation config separation, hosted actions External | 1.07,External |

## Onboarding (ONB)
| ID | Source locator | Requirement | Disposition | Work package |
| --- | --- | --- | --- | --- |
| ONB-01 | Ch.1–2, tables 4–16 | Six engagement categories, common conditional steps, versioned questions, review, guidance, back/continue/save, mobile/keyboard and errors | Baseline workflows.mjs and wizard; Foundation UI and persistence tests | 1.05,3.01 |
| ONB-02 | Table 37 UX-01 | Separate verified occupant invitation route | Baseline /onboarding/invitation | 1.04,3.07 |
| ONB-03 | UX-02–03 | Free registration skip irrelevant commercial stages; validate role/intent eligibility | Extend: verify and finalise conditional logic | 3.01 |
| ONB-04 | UX-04–05 | Reuse authorised properties; multiple compatible service selections | Extend: authorised asset API and versioned forms; verify service combination rules | 3.01–3.02 |
| ONB-05 | UX-06–08 | Optional/unknown fields; cross-field validation; protect unsaved edits | Extend: versioned conditional validation and persistent drafts; further acceptance | 3.01 |
| ONB-06 | UX-09–12 | Persist across sessions, editable review, contextual reference, My Applications tracking | Baseline: shared onboarding applications and draft/resume; deepen assessment and tracking | 3.01–3.03 |
| ONB-07 | UX-13–14 | Stable catalogue references and release rules; accessible form tests | Foundation design/browser; catalogue admin deferred | 1.05,3.04 |
| ONB-08 | Table 31 | Residential verified customer, ownership/self-management/delegation, existing properties, structured addresses and duplicate matching, property profiles, access, tenure, multiple properties and professional organisations | Foundation data/access/import; extend actual onboarding registration and eligibility | 3.01–3.02 |
| ONB-09 | Table 31,41 | Residential multiple services/add-ons, approved price/GST/discount, actual booking and confirmation | Deferred operational booking and finance; commercial values Decision | 3.04,4.01,6.03 |
| ONB-10 | Table 32 | Commercial legal entity/ABN, authority, buildings/levels/tenancies/common areas, asset register, scope/frequency/reporting, suitability/capacity, proposal and mobilisation | Extend structured intake; specialist operation deferred | 3.01,3.05–3.06,7.02 |
| ONB-11 | Table 33 | Co-Living suitability, room capacity/features, shared areas, rental/room/parking assumptions, furnishing budget, fees/utilities, compliance, proposals, procurement/readiness, occupancy and leasing | Extend structured intake; operational/financial workflows deferred | 3.01,3.05–3.06,7.04,8.04–8.06 |
| ONB-12 | Table 34 | Co-Working operator/authority, office/desk/meeting inventory, hierarchy, access/hours, members, inspections/maintenance/reporting, capacity assessment and reviewed proposal | Extend intake; deferred operations | 3.01,3.05–3.06,7.05 |
| ONB-13 | Table 35 | Construction project type incl modular, scope/exclusions/work packages, budgets, programme/milestones, stakeholders, procurement/contracts, risk/quality, drawings and approvals, professional fees and mobilisation | Extend intake; specialist delivery deferred | 3.01,3.05–3.06,7.06,7.08 |
| ONB-14 | Table 36 | Subscriptions versioned approved plans, eligibility, property enrolment, allowances/exclusions, frequency/authority, term/cancel/renew, amendments, failure/grace and activation | Foundation references; deferred commercial fulfilment and billing | 3.04–3.06,6.05,7.09 |
| ONB-15 | Ch.6, ONB-003/004; tables 27,38,39 | Shared API, identity/authority, persist responses, evidence, immutable history, no duplicate grants | Foundation: 001–005, onboarding.mjs, identity and tests | 1.02–1.04 |
| ONB-16 | ONB-005/006; table 41 | Admin queues, assessor/approver separation, information requests, verified property match, published/versioned proposal, terms, agreement receipt, decline/revise, payment state | Baseline controlled assessment/proposals; complete administrative and commercial workflow | 3.03–3.06,2.03 |
| ONB-17 | ONB-007, table 39 | Private documents, service and report handoff, bookings, communication, activated Client/Tenant workspace | Extend: protected record/notice foundation; operational booking, document/report and activation later | 3.06–3.07,4.01–4.09,5.09 |
| ONB-18 | Table 41 | Acceptance: returning user, saved draft, professional review, free verified property, claim denial, booking, establishment, discovery, subscription, invitation, duplicate, failed payment, cross-customer denial, restart/backend recovery | Foundation subset tested; all commercial scenarios allocated 3/4/6/7 and final 9 | 1.04,3,4,6,7,9.03 |
| ONB-19 | ONB-008, table 48 | Hosted service, real database/IdP, storage, scanner, booking and payment provider | External; simulated services Phase 1 | External |
 
## Tenant (TP)
| ID | Source locator | Requirement | Disposition | Work package |
| --- | --- | --- | --- | --- |
| TP-01 | Tables 3,22,27 | My Requests, My Tenancy, Documents, Help Centre, My Account; responsive invitation sign-in | Baseline navigation and shared identity; Foundation acceptance | 1.04–1.05,5.06 |
| TP-02 | Tables 23,28–30,37,39 | Category/subtype, contextual fields, search/filter/pagination/counts, confirmation/ref, action required, status/timeline, unread, conversation, multiple evidence, resolved confirmation/reopen | Extend unified request functionality; verify all historical Priority 1 enhancements (do not assume standalone parity) | 5.06 |
| TP-03 | Tables 31,40 | Verified property contacts, emergency instructions, urgent classification, escalation/acknowledgement, time/evidence and follow-up | Extend: urgent and contact workflow baseline; actual contacts verified later | 2.02,5.06 |
| TP-04 | Table 32 | Independently authorised multiple/current/former/joint tenancies, co-living room context, notices, renewal and vacating | Extend: explicit tenancy grants and notices; expanded lifecycle later | 5.05,5.08,7.04 |
| TP-05 | Table 33 | Confirmed inspection type/date/attendee, preparation, availability, change request, access, history, reports, condition report review | Extend: appointment response baseline; full inspection/report work | 4.03,4.07–4.09,5.07 |
| TP-06 | Ch.7 §9; table 39 | Agreements, statutory forms, report/doc category/version/date/search/download, moving-in/vacating checklist and acknowledgement | Extend: authorised documents and guide pages; historical binary library later | 4.09,5.08,5.10 |
| TP-07 | Tables 34,37,40 | Receipt, reply, action/status, appointment/reminder, document, resolution, property notice; portal/email; retry/ack/monitor | Foundation email/scan job contracts; full notifications later | 1.06,5.09 |
| TP-08 | Table 35 | Knowledge centre moving in, maintenance, urgent, inspection, tenancy, moving out, account support; search and emergency guidance | Baseline/extend knowledge management | 2.07,5.08 |
| TP-09 | Table 36 | Scoped staff, category routing, urgent/unanswered queue, templates, reassignment, work orders, scheduling, delivery tracking, SLA/audit and confidential escalation | Foundation scope, audit, workers; operational functionality later | 1.04,2.01–2.08,4.03–4.06 |
| TP-10 | Table 37 | Browser sign-in, central database, concurrent revision guard, private storage/scan, recovery/revocation, reliable outbox | Foundation tests; native operation regressions | 1.01–1.06 |
| TP-11 | Table 28; ch.7 Priority 2 | Related requests, saved drafts, downloadable history, satisfaction feedback, optional SMS/push/intelligent knowledge/PWA | Related requests 2.02; history 5.10; other enhancements separate backlog | 2,5,Optional |
| TP-12 | STR tables 18,25 and TP scope | Rent/financial transactions beyond original service-request MVP | Deferred financial workspace; regulated policies Decision | 6.07–6.13 |
 
## Client (CP)
| ID | Source locator | Requirement | Disposition | Work package |
| --- | --- | --- | --- | --- |
| CP-01 | Exchange 5, tables 25–26,29 | Seven destinations; portfolio activity, decisions, appointments, searchable property registers, property-centric views | Baseline registers/views; enhanced portfolio/exception metrics | 5.01–5.02 |
| CP-02 | Tables 27,29; exchange 5 §5–6 | Owner, agency, commercial, strata, building, co-living and construction; membership, delegates, team access, bulk actions and asset hierarchy | Foundation business data and grants; bulk and specialist operations later | 1.02,1.04,5.02,7 |
| CP-03 | Table 29; exchange 5 §9 | Service requests, authorised instructions, booking visibility, recurring/bulk schedules, delivery progress | Extend existing requests and recorded appointments; booking engine later | 4.01–4.04,5.03 |
| CP-04 | Tables 28–29 | Shared ticketing, staff communication, automation and SLA | Baseline property scope and conversations; advanced management later | 2.02,5.03 |
| CP-05 | Tables 26,29 | Authorised tenancies, invitations, occupancy and handoffs | Foundation permissions; expanded tenure lifecycle | 1.04,5.05 |
| CP-06 | Tables 26,29 | Issued report/document access, portfolio reporting, exports | Extend binary versions and reporting | 4.08–4.09,5.10 |
| CP-07 | Tables 26,28–29 | Quotations, delegated approvals/expenditure limits, configurable approval chains and revisions | Baseline scoped decisions; revisions/approval chain later | 2.03,5.04 |
| CP-08 | Tables 26,29; STR tables 25,36 | Invoice and billing visibility, payment management, subscriptions, rental income, settlement and reconciliation | Baseline invoice read, finance references; full payment operations later | 6.04–6.06,6.10–6.17 |
| CP-09 | Exchange 5 §7, tables 31–34 | Governing dashboard/register/detail/form/approval templates and accessible responsive navigation | Foundation design + page matrix | 1.05 |
| CP-10 | Table 27 | Sector-specific lease, common-property works, occupancy, turnovers, facilities, milestones, defects, handover | Deferred specialist workspaces | 7.02–7.06 |

## Admin (AP)
| ID | Source locator | Requirement | Disposition | Work package |
| --- | --- | --- | --- | --- |
| AP-01 | Tables 13,19,32,34 | Today priorities, personal tasks, overdue/exception/appointment/decision queues, team metrics | Extend existing Today; operational command centre | 2.01 |
| AP-02 | Tables 33–35 | Inbox, individual assignment, routing, saved filters/views, SLA, escalation, collision, related/duplicates, templates, reminders, secure attachments, feedback | Foundation security/attachment; operations later; feedback optional | 1.04,1.06,2.02 |
| AP-03 | Table 33 | Declined/revised quotes and cancellation; category-specific report before closure; controlled notice withdrawal/reissue | Extend lifecycle corrections | 2.03 |
| AP-04 | Table 33; table 34 | Prospective client/enquiry before property; onboarding reviews/authority, service eligibility, scope, agreement, activation | Extend enquiries and onboarding operational centre | 2.04,3.03–3.07 |
| AP-05 | Tables 19,32,34 | Clients, organisations, portfolios, assets, tenancies, occupants, subscriptions, comprehensive property/customer workspace | Foundation schema; 360-degree operations later | 1.02,2.05 |
| AP-06 | Tables 33,39 | Server-enforced record-level access, roles (operations manager, support, onboarding, coordinator, inspector, maintenance coordinator, QA, finance, sysadmin, auditor), individual assignment/delegated authority | Foundation MFA/global vs scoped; detailed staff governance deferred | 1.04,2.06 |
| AP-07 | Table 34 | Administration tools: catalogue/pricing, workflow configuration, knowledge base, templates, audit, integration settings | Foundation design/interfaces; management tools later | 2.07–2.08 |
| AP-08 | Tables 34,36 | Calendar day/week/month/agenda, availability/leave/skills, staff allocation, service duration/travel buffers, conflict checks, recurring, contractor register/credentials/attendance, variations, reschedule and completion | Extend appointment/work order baseline; full engine deferred | 4.01–4.06 |
| AP-09 | Tables 19,32,34 | Inspection report review/QA, evidence, compliance, document issue, corrections/versioning | Extend issue baseline; authoring and quality workflow later | 4.07–4.10 |
| AP-10 | Table 37 | Finance overview, rental accounts, transactions, charges, settlements, billing, contractors, referrals, bonds, refunds/disputes, reconciliation, config/audit | Foundation references, full finance centre deferred | 6.01–6.18 |
| AP-11 | Table 38 | Residential, Commercial, Strata, Co-Living, Co-Working, Construction, subscriptions, leasing | Foundation data/programmes; specialist operations and native leasing later | 7,8.04–8.06 |
| AP-12 | Ch.6 stage 4; table 33 | Dedicated Admin browser, accessibility, container and cross-application acceptance | Foundation CI now includes existing admin browser and expanded matrix | 1.05,9.03 |
 
## Stripe (STR)
| ID | Source locator | Requirement | Disposition | Work package |
| --- | --- | --- | --- | --- |
| STR-01 | Tables 9–10,12,27,37 | Shared payment engine, customer/account/provider/mode references, integer cents, idempotency, signed webhook, immutable audit, allocation vs actual settlement, restricted credentials | Foundation existing contracts/payment-policy and signed invoice reader; reference tables not financial ledger | 1.02,1.06,6.01–6.02 |
| STR-02 | Tables 9–10,15–16,37 | Versioned product/price, fee/tax/commission rules, determinism; GST independent of expenses | Decision pricing/GST/commission basis; configurable development policy | 6.03 |
| STR-03 | Tables 9–11,24–25,36 | Orchestration, Checkout/Payment Element, service/maintenance/inspection/agency invoices and payment statuses | Deferred test-mode workflows; actual movement disabled | 6.04 |
| STR-04 | Tables 9–11,18,25,36 | Recurring billing, subscription plans/enrolments, renew/change/cancel, entitlements and invoice failure recovery | Foundation references; full billing deferred | 6.05 |
| STR-05 | Tables 5,25,29,36–37 | Restricted Customer Portal sessions, billing methods, invoices and supported actions | Existing policy only; actual portal integration later | 6.06 |
| STR-06 | Tables 18,21–24,36–37 | Rent obligations, schedule/frequency, arrears, credits, paid-to, partial payment, gross rent credit, tenancy ledger, statements | Deferred; lawful rent/trust/charge model Decision | 6.07 |
| STR-07 | Tables 9–11,18,25 | BECS setup, mandate update/replace/revoke, recurring collection and failure | Deferred; no real mandate import/collection | 6.08 |
| STR-08 | Tables 18,24 | Other bills/water/utilities, approved manual charges, payment arrangements/assistance | Deferred | 6.09 |
| STR-09 | Tables 5,10–11,21,25,36 | Connected accounts and embedded onboarding, verification, landlord/referrer mappings, eligibility, payout visibility | Deferred test integration, Connect approval Decision | 6.10 |
| STR-10 | Tables 9–11,21,24,36 | Transfers, payouts, reversal, settlements, approved contractor payments, referral commissions, risk reserve, exceptions | Deferred; funds-flow, bank setup, settlement frequency, commission duration Decision | 6.11 |
| STR-11 | Tables 18,21,24,36 | Rental/security/pet bond record, lodgement, variation/release, no Stripe custodianship | Policy restriction retained; statutory records later | 6.12 |
| STR-12 | Table 18 | Tenant payment overview, rental payments, schedule, mandates, make payment, bills, ledger, receipts/statements, bond, methods, assistance, reminders | Deferred tenant financial workspace | 6.13 |
| STR-13 | Tables 5,6,7,25,29 | Client billing/invoices/subscriptions, rental income, connected accounts, settlement visibility, statements, payment methods, restricted own access | Deferred client finance; invoice visibility baseline | 6.14 |
| STR-14 | Tables 21–22,26 | Admin finance overview, rental management, transactions, settlements, billing, bonds, accounting, configuration; property/tenancy financial workspace, role-specific permissions | Deferred admin finance | 6.15 |
| STR-15 | Tables 9–12,25–26,37 | Refunds, disputes, compensating ledger, separate approvals, bank account change verification/notification | Deferred; independent approval design foundation | 6.16 |
| STR-16 | Tables 9–12,21,40 | Ledger postings, daily provider/bank reconciliation, GST reserves, accounting integration/export, exceptions/reporting/audit | Deferred; accounting platform and GST treatment Decision | 6.01,6.17 |
| STR-17 | Table 11 | SetupIntent, mandate, PaymentIntent, invoice, subscription, account, transfer, payout, refund, dispute events | Foundation only signed invoice event subset; remaining event lifecycle later | 6.02,6.04–6.18 |
| STR-18 | Tables 12,26,37,39–41 | Environment/account separation, failure handling, token minimisation, dual approvals, monitoring, idempotency, finance acceptance | Foundation isolated synthetic invoice tests and security; complete sandbox payment acceptance later | 1.06,6.18,9.05 |
| STR-19 | Tables 16,40 | Legal rental/trust authority, Connect model, GST registration/classifications, fee GST, commission basis/duration, risk/reserves, actual Stripe accounts/products/mandates, bank and accounting arrangements | Decision/External; no assumed prices, live account configuration, real payment or rental-funds movement | 6,External |

## Phase allocation cross-check
| Phase | Requirement groups |
| --- | --- |
| 1 Development foundation | F-01–08; relevant PW/ONB/TP/CP/AP/STR foundation rows |
| 2 Admin operations | AP-01–07, TP-03/09, CP-04/07, ONB-16 |
| 3 Onboarding | ONB-01–18; AP-04 |
| 4 Service delivery | AP-08/09, CP-03/06, TP-05/06, ONB-09/17 |
| 5 Customer portals | TP-01–11, CP-01–09 |
| 6 Finance | STR-01–19, AP-10, CP-08, TP-12, ONB-14 |
| 7 Specialist sectors | ONB-10–14, CP-02/10, AP-11, TP-04 |
| 8 Public functional integration | PW-01–08, AP-04/11, ONB-11/17 |
| 9 Comprehensive final acceptance | F-08, PW-08, ONB-18, AP-12, STR-18; all assigned work package evidence |
| External activation | F-09, PW-09, ONB-19, STR-19; original historical deployment instructions superseded |
| Optional | TP-11 saved drafts/feedback/SMS/push/intelligent knowledge/PWA; other advanced analytics |
 
## Scope decisions and open acceptance
- Standalone prototypes and earlier Cloudflare architecture are historical; do not reinstate them. Unified PostgreSQL is authoritative.
- The archives use different historical navigation labels. Preserve current seven core client/admin and four tenant destinations, role-conditional admin items; feature names map into these workspaces, not separate applications.
- No final pricing, rental trust, GST classification, fee, commission, bank/accounting or payment movement decision is made here. Modular and maintenance dedicated onboarding scope remain explicit business decisions; operational sector support is Phase 7.
- The source archives themselves identify reconstructed or unavailable earlier material. This normalised register covers the available requirement families and explicitly allocates the deferred work; it is not a verbatim row-for-row certification of unavailable history or a full feature-by-feature implementation audit of later phases. Future phases must refine field-level acceptance from these guides.

# Phase 1 acceptance and handover

**Technical acceptance: PASSED for source commit `af72a0ad284d4a8992a9423b23ecc84144795697` on 30 November 2026. Owner review and approval remain outstanding.** This is a development-only acceptance, not production approval. The documentation-only handover commit records the tested source SHA; confirm the current branch's workflows before Phase 2. Do not merge main, deploy, or commence Phase 2 without approval.

## Verified source and evidence

- Branch: Sprint-V.3. Starting acceptance candidate: cbeaa5bae32a6edc9d0abfff0d3ab000371846c8.
- Main remained d27d08a3e8078aab131aa702fa94c8470a3c2bf0.
- [Foundation verification — PASS](https://github.com/info-rbp/proinspect-property-services-application/actions/runs/46368278376): all steps passed, 7 Node foundation tests, 10 Playwright tests, zero failures. Exact release identity checked.
- [Unified regression — PASS](https://github.com/info-rbp/proinspect-property-services-application/actions/runs/46368278395): all verification and infrastructure-validation steps passed, including portal browser tests, shared PostgreSQL migrations and cross-role workflows, Node HTTP, Linux image build, unified container browser acceptance, local staging and production-profile sitemap/operational safety and deployment-profile validation.
- [Foundation screenshots and test artifact](https://github.com/info-rbp/proinspect-property-services-application/actions/runs/46368278376/artifacts/15353272151) (runner artifact retention applies). [Current branch workflow results](https://github.com/info-rbp/proinspect-property-services-application/actions?query=branch%3ASprint-V.3).
- All six supplied Word archives were reopened and reconciled in [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md): 90 consolidated requirement groups, with source locators, disposition and phase/work-package allocation.

## Work-package acceptance

| Task | Implementation/evidence | Result |
| --- | --- | --- |
| 1.01 | scripts/development, DEVELOPMENT.md; fresh init, repeated seeding/reset, disposable isolation | PASS |
| 1.02 | 003–005 migrations, populated V2 upgrade, preservation of original rows, foreign-key and concurrent allocation checks, authenticated restricted role rehearsal | PASS |
| 1.03 | versioned import, preview, conflict, retry and guarded rollback tests | PASS |
| 1.04 | ten synthetic identities through local issuer, registration/recovery, staff MFA, access administration and negative role/scope tests | PASS |
| 1.05 | shared design, 31 representative routes at 390/768/1280 px, automated accessibility at mobile/desktop, wizard draft persistence; corrected public account-link contrast | PASS (automated representative coverage) |
| 1.06 | local adapters, quarantine, failure/retry, interrupted/stale lease, redrive, idempotency and signed synthetic invoice tests; missing-quarantine handling fixed | PASS |
| 1.07 | configuration rejection, isolated setup and exact release source; both CI workflows | PASS |
| QA | Both workflows complete successfully on the same exact source SHA above | PASS |
| Owner sign-off | Review the register, acceptance evidence, screenshots and decisions; explicitly authorise closure | PENDING |

## Closure checklist

- [x] Dedicated foundation verification passed.
- [x] Unified application regression passed.
- [x] Existing integration acceptance passed.
- [x] Populated V2 database upgrade rehearsal completed.
- [x] Database permission review and restricted authentication rehearsal completed.
- [x] Expanded responsive and automated accessibility testing completed.
- [x] Remaining identified Phase 1 integration recovery scenarios tested and corrected.
- [x] Six guides reconciled.
- [x] Final application source commit verified following all code and test changes (see exact SHA and run links above). The handover itself changes documentation only; its branch-head runs must also be checked.
- [ ] Owner has reviewed and approved final acceptance report.

## Implementation history

| Commit | Change |
| --- | --- |
| c16c652d | Populated database upgrade, permission rehearsal, integration recovery, responsive browser matrix |
| a9286b04 | Six-guide traceability, corrected negative SQL test and restricted HTTP/wizard tests |
| 4dfd34d2 | Corrected public account-entry contrast |
| af72a0ad | Independent restricted web/worker database logins, narrower column permissions, lock-only mutation rejection and negative tests |

Earlier failed runs were addressed: the negative SQL query referenced an incorrect column, and the public home account link failed automated colour contrast. Neither failure is left unresolved in the accepted source. Superseded in-progress runs were cancelled by subsequent pushes; only the two successful runs on the source SHA above establish acceptance.

## Scope, limitations and decisions

- The unified Node/PostgreSQL architecture supersedes historical separate-worker/D1 prototypes. The requirement register normalises available source families; it does not certify missing historical records, or field-by-field implementation of later phases.
- Least-privilege roles are authenticated and tested in a uniquely named disposable loopback database. Hosted grants have not been installed. The local all-in-one launcher retains a disposable owner for synthetic data and adapters. Application scope is enforced server-side, not by a comprehensive PostgreSQL RLS design. Final hosted credentials and grants require a separate authorised activation decision.
- Responsive and automated accessibility results are representative Chromium evidence, not a full WCAG certification or manual visual approval. The owner can review the synthetic screenshots.
- Integration evidence covers simulated services and signed synthetic Stripe invoice events. No real account activation, payment, mandate, rent collection or funds movement occurred.
- No Google Cloud resource changes, hosted migration, production deployment, main merge, or live customer records/transactions. Infrastructure validation and production-profile tests were local CI validation only.
- Booking, contractor, inspection/report, finance/billing/ledger, specialist and native public workflows retain their assigned later-phase scope. Commercial pricing, funds flow and regulatory/operational decisions remain open as identified in the register.

## Owner approval and handover

Review this report and the traceability register, confirm the branch-head workflows, review the representative screenshots, and explicitly approve Phase 1 before beginning Phase 2. All future development remains isolated on the approved development branch unless the owner directs otherwise.

Owner approval: **PENDING**.

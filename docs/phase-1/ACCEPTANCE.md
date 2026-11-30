# Phase 1 acceptance and handover

**Status: CLOSED — 30 November 2026.** Technical acceptance passed, and the owner's request to formally close Phase 1 is treated as authorisation for development-only closure. This does not assert that the owner independently inspected every screenshot or manually certified accessibility. The exact accepted development baseline is `4dc6bbd06bc6502dde35f48629635a0e21cc994f`; the subsequent closure record changes documentation only. No production approval, merge to main, deployment or Phase 2 implementation is authorised by this closure.

## Verified source and evidence

- Branch: Sprint-V.3. Starting acceptance candidate: cbeaa5bae32a6edc9d0abfff0d3ab000371846c8.
- Main remained d27d08a3e8078aab131aa702fa94c8470a3c2bf0.
- **Accepted Phase 1 baseline:** [`4dc6bbd06bc6502dde35f48629635a0e21cc994f`](https://github.com/info-rbp/proinspect-property-services-application/commit/4dc6bbd06bc6502dde35f48629635a0e21cc994f); tree `1df1551e852ec73d096181fbc49bddff6260d04a`. This is a fixed Git commit, not the moving branch head. The original application/test source was `af72a0ad284d4a8992a9423b23ecc84144795697`; the only intervening file change was this acceptance report.
- [Final baseline foundation verification — PASS](https://github.com/info-rbp/proinspect-property-services-application/actions/runs/46368711038): every job step passed, including the exact release-identity check.
- [Final baseline unified regression — PASS](https://github.com/info-rbp/proinspect-property-services-application/actions/runs/46368711406): both verification and infrastructure-validation jobs and all steps passed.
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
| QA | Both workflows complete successfully on the original source and exact accepted baseline SHA | PASS |
| Owner sign-off | Formal closure requested by the owner in the project conversation on 30 November 2026; no independent manual review asserted | AUTHORISED |

## Closure checklist

- [x] Dedicated foundation verification passed.
- [x] Unified application regression passed.
- [x] Existing integration acceptance passed.
- [x] Populated V2 database upgrade rehearsal completed.
- [x] Database permission review and restricted authentication rehearsal completed.
- [x] Expanded responsive and automated accessibility testing completed.
- [x] Remaining identified Phase 1 integration recovery scenarios tested and corrected.
- [x] Six guides reconciled.
- [x] Final application source and handover baseline commits verified following all code and test changes (see exact SHAs and run links above).
- [x] Owner authorisation for formal Phase 1 closure recorded (manual visual review not asserted).

## Implementation history

| Commit | Change |
| --- | --- |
| c16c652d | Populated database upgrade, permission rehearsal, integration recovery, responsive browser matrix |
| a9286b04 | Six-guide traceability, corrected negative SQL test and restricted HTTP/wizard tests |
| 4dfd34d2 | Corrected public account-entry contrast |
| af72a0ad | Independent restricted web/worker database logins, narrower column permissions, lock-only mutation rejection and negative tests |

Earlier failed runs were addressed: the negative SQL query referenced an incorrect column, and the public home account link failed automated colour contrast. Neither failure is left unresolved in the accepted source. Superseded in-progress runs were cancelled by subsequent pushes; the successful source and final baseline runs linked above establish acceptance.

## Scope, limitations and decisions

- The unified Node/PostgreSQL architecture supersedes historical separate-worker/D1 prototypes. The requirement register normalises available source families; it does not certify missing historical records, or field-by-field implementation of later phases.
- Least-privilege roles are authenticated and tested in a uniquely named disposable loopback database. Hosted grants have not been installed. The local all-in-one launcher retains a disposable owner for synthetic data and adapters. Application scope is enforced server-side, not by a comprehensive PostgreSQL RLS design. Final hosted credentials and grants require a separate authorised activation decision.
- Responsive and automated accessibility results are representative Chromium evidence, not a full WCAG certification or manual visual approval. The owner can review the synthetic screenshots.
- Integration evidence covers simulated services and signed synthetic Stripe invoice events. No real account activation, payment, mandate, rent collection or funds movement occurred.
- No Google Cloud resource changes, hosted migration, production deployment, main merge, or live customer records/transactions. Infrastructure validation and production-profile tests were local CI validation only.
- Booking, contractor, inspection/report, finance/billing/ledger, specialist and native public workflows retain their assigned later-phase scope. Commercial pricing, funds flow and regulatory/operational decisions remain open as identified in the register.

## Owner approval and handover

Owner authorisation: **RECORDED — 30 November 2026** (request to formally close Phase 1 in the ProInspect App Rebuild project conversation). All ten closure checklist entries are satisfied on that basis. Representative screenshots remain available for optional review; no independent manual sign-off is claimed.

The immutable accepted baseline is `4dc6bbd06bc6502dde35f48629635a0e21cc994f`. Use it for reproduction, comparisons and any recovery planning; the moving `Sprint-V.3` branch contains this documentation-only closure record as a descendant. Do not reset, rewrite or replace the accepted baseline. A separate release/tag or new branch is not required. Future development agents should read [README.md](README.md), [REQUIREMENTS_TRACEABILITY.md](REQUIREMENTS_TRACEABILITY.md) and the governing design, data, identity and integration guides before changing application code.

**Phase 2 status: NOT COMMENCED.** Phase 1 is formally closed for development. Phase 2 is eligible to begin only under a separate owner instruction, preserving synthetic data, simulated services, automated verification and all production restrictions. Review any closure-record CI results before undertaking new code changes. If a new defect is identified, record it and address it through a controlled follow-up rather than rewriting this baseline.

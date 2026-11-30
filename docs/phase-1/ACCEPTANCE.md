# Phase 1 acceptance and handover
Status: implementation candidate, acceptance pending until exact final commit has passing foundation and regression workflows. Do not merge main or deploy.
| Task | Evidence | Acceptance gate |
| --- | --- | --- |
| 1.01 | scripts/development, DEVELOPMENT.md | fresh init, reseed, reset and isolation tests |
| 1.02 | 003–005 migrations, DATA_AND_IMPORTS.md | fresh and existing-schema upgrade, relational integrity and role review |
| 1.03 | importer, format, import.test.mjs | preview, conflict, retry, guarded rollback |
| 1.04 | account-access, development provider, IDENTITY.md | ten identities, recovery, MFA, negative access controls |
| 1.05 | UNIFIED_APPLICATION_DESIGN_GUIDE.md, shared views/CSS | component tests, representative responsive and accessible pages |
| 1.06 | adapters, capture tables, existing outbox, INTEGRATIONS.md | quarantine, failure, retry, redrive, idempotency, signed synthetic invoice |
| 1.07 | isolation, release build, CONFIGURATION.md | exact release source and prohibited configuration tests |
| QA | foundation-verify.yml and verify.yml | both pass for exact candidate SHA; inspect job steps, not just workflow name |
Sources: six V.2 guide requirements recorded in README.md; public design guide, unified production, onboarding, admin, tenant and finance documents remain authoritative baseline. Historical transcript reports uncommitted integrations; these were reconstructed, not recovered. No new live credentials, deployment or production migration. All six reattached archives have been reconciled in REQUIREMENTS_TRACEABILITY.md. Upgrade/least-privilege, representative page matrix and expanded integration recovery tests are now in the foundation workflow. The existing baseline cbeaa5b passed foundation run 46363234853 and regression run 46363234904. Final acceptance requires the latest code and tests to pass, followed by owner approval. Earlier test runs are not acceptance of later commits. Phase 2 may commence only after required acceptance is established. Full booking, contractor, inspection/report, billing/ledger, specialist and native public workflows are deferred to their agreed phases, not claimed implemented.

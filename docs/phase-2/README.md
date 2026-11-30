# Phase 2 — Admin Portal and operational control
Status: commenced; first development increment, acceptance pending. Branch: Sprint-V.3.
Owner instruction: begin Phase 2 on the closed Phase 1 baseline. No hosted configuration, real records, live communications, provider transactions, main merge or deployment.
Preserve the accepted Phase 1 SHA 4dc6bbd06bc6502dde35f48629635a0e21cc994f and closure record. The subsequent documentation-only head f3c16cd3 had a foundation CI failure (run 46377173640, PostgreSQL connection terminated by administrator command in populated upgrade test); reverify, do not alter prior acceptance evidence.

Source: docs/phase-1/REQUIREMENTS_TRACEABILITY.md AP-01–07, TP-03/09, CP-04/07, ONB-16; docs/ADMIN_PORTAL.md; docs/UNIFIED_APPLICATION_DESIGN_GUIDE.md. Original historical Word exports need renewed access for full ADM-002 field-by-field comparison.
| Work package | First increment | Remaining |
| --- | --- | --- |
| 2.01 Today | Scoped personal tasks, unassigned, overdue, follow-up and revoked assignment queues, dead-letter exceptions, team workload, existing appointment/decision panels | Team performance trends, detailed exception resolution and acceptance |
| 2.02 Helpdesk | Property-scoped individual assignment, configurable category/priority routing, immutable response targets, first external response, personal saved views, follow-up, related/possible duplicate records, versioned response templates, stale-form rejection | Escalation/reminder delivery through isolated outbox, advanced search, collision/reassignment UX, broader browser tests |
| 2.03 Lifecycle | Existing shared quotation, appointment and work-order workflows retained | Declined/revised quotation, cancellation, rescheduling and report-before-close rules; notice withdrawal/reissue |
| 2.04 Enquiries | Existing public legacy gateway unchanged | Property-less enquiries with explicit authority and conversion |
| 2.05 360 workspace | Existing scoped property detail retained | Organisations, portfolios, assets, occupancies, services and commercial records |
| 2.06 Staff permissions | Assignments require existing enabled property management grants, confidential cases require sensitive grant and staff MFA | Granular responsibilities, delegated authorities, confidential workflow and role acceptance |
| 2.07 Configuration | Property-scoped access administrators can publish immutable routing targets and response templates | Catalogue, workflow rules, knowledge base, integration settings and controlled publishing |
| 2.08 Audit/exceptions | Append-only request control events, existing portal audit, dead-letter visibility, optimistic revisions, idempotent HTTP writes | Full exception register, resolution, audit search/export and broader operational events |

Use pnpm foundation init then pnpm foundation start (see phase-1/DEVELOPMENT.md for exact commands). Migration 006 is additive; existing request rows remain unchanged. New controls are served only in APP_ENV=local. No policy or SLA is silently assumed: an authorised administrator publishes a property/category/priority rule in the development configuration centre. Rules apply to new requests; elapsed first-response targets are snapshots, not retroactive commitments. Staff-only notes do not satisfy response targets. Follow-up reminders are queue indicators only, not scheduled messages. Possible duplicates are suggestions, never automatic merges. Response templates require an explicit send action through the existing audience-scoped reply operation.

Tests: existing development/role rehearsals, unified checks and tests/workspaces/admin-operations.test.mjs. No claim of completion until exact-head CI and broader Phase 2 acceptance pass.

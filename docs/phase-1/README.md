# Phase 1 development foundation

Sprint-V.3 starts at d27d08a3e8078aab131aa702fa94c8470a3c2bf0. Git ancestry and a zero tree diff establish that Sprint-V.2 (ec99f0b) is fully included. This branch is for isolated development. Its CI runs locally on GitHub runners with disposable data.

**Phase 1 status: CLOSED — 30 November 2026.** Accepted development baseline: [`4dc6bbd06bc6502dde35f48629635a0e21cc994f`](https://github.com/info-rbp/proinspect-property-services-application/commit/4dc6bbd06bc6502dde35f48629635a0e21cc994f). Both [foundation](https://github.com/info-rbp/proinspect-property-services-application/actions/runs/46368711038) and [unified regression](https://github.com/info-rbp/proinspect-property-services-application/actions/runs/46368711406) workflows passed against that exact commit. Owner closure authorisation and scope limitations are recorded in [ACCEPTANCE.md](ACCEPTANCE.md). The baseline is the immutable SHA, not the moving branch name. Phase 2 subsequently commenced under separate owner instruction; see [Phase 2 register](../phase-2/README.md). All development and production restrictions remain in force.

## Implementation and verification register

| Task | Starting point and implementation target | Acceptance evidence |
| --- | --- | --- |
| 1.01 Development environment | Preserve the single Node listener, React Router website and four PostgreSQL workspaces. Add a loopback development cluster, generated credentials, ten identity profiles and repeatable lifecycle commands. | Clean setup, seed twice, reset, same-origin browser journey and Linux image |
| 1.02 Shared data | Retain 001 onboarding and 002 workspaces. Extend customer, organisation, asset, occupancy, operational and financial reference relationships incrementally. | Upgrade, relational constraints, history and fixture queries |
| 1.03 Imports | Preserve operational identifiers and scope. Map versioned source records, validate and reconcile before transactional writes. | Valid, duplicate, conflicting, missing and retry/rollback scenarios |
| 1.04 Identity | Keep OIDC, PKCE, staff MFA, scoped grants and independent decisions. Supply a development provider, controlled access lifecycle and audit history. | Sign-in through normal callback, invites, revocation, separation and restricted records |
| 1.05 Design | Reuse public React components, onboarding wizard and private server-rendered shell. Consolidate existing tokens, components and accessible interaction states. | Layout, keyboard, role navigation and accessibility tests |
| 1.06 Integrations | Extend the existing outbox, worker leases, evidence quarantine and signed invoice reader with inspectable local adapters and failure recovery. | Claims, duplicate delivery, scan verdicts, retries, dead letters and redrive |
| 1.07 Configuration | Separate development, tests and hosted profiles. Preserve deployment settings. Bind builds to source and document service/region mismatch. | Configuration rejection, release identity and branch-only CI |

## Requirements and source decisions

| Governing export | Requirements carried into this phase | Preserved implementation |
| --- | --- | --- |
| Public Website Guide | Public navigation, responsive routes, catalogue and existing brand | React Router website and public acceptance suite |
| Onboarding Portal Guide | Six versioned intakes, resumable applications, identity and independent verification | Shared onboarding APIs, wizard, immutable submissions and proposal receipts |
| Tenant Portal Guide | Own tenancy, current authority, protected conversations, quarantined evidence | Tenant request lifecycle, property contacts and issued records |
| Client Portal Guide | Seven destinations, portfolio to property navigation, delegated approvals and document grants | Client registers, scoped cases, quotations and finance views |
| Admin Portal Guide | Navy/teal operational shell, triage, separation of staff responsibilities and decision history | Scoped administration, intake review, appointments and work orders |
| Stripe Integration and Workflow Guide | Provider references scoped by mode and account, separate obligations, payment, allocation and actual settlement | Signed invoice reader, published terms/catalogue and audited approvals |

The six original Word exports include historical chat and prototypes. Their separate-host, D1 and illustrative pricing proposals are superseded by the unified PostgreSQL runtime and the Phase 1 scope. The existing production handover, portal guides, finance architecture and migration acceptance documents establish the V.2 implementation baseline. Public copy, external cutover, new booking and payment workflows belong to later work.

## Handover documents
- [Development](DEVELOPMENT.md)
- [Data and imports](DATA_AND_IMPORTS.md)
- [Identity](IDENTITY.md)
- [Integrations](INTEGRATIONS.md)
- [Configuration](CONFIGURATION.md)
- [Unified application design](../UNIFIED_APPLICATION_DESIGN_GUIDE.md)
- [Acceptance and handover](ACCEPTANCE.md)

- [Six-guide requirements traceability](REQUIREMENTS_TRACEABILITY.md)

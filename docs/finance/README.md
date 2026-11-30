# ProInspect Stripe infrastructure and integration standard

The [unified production guide](../UNIFIED_PRODUCTION.md) governs the consolidated release. This document records the original workstream.

Version 0.1 | 30 November 2026 AWST | Draft for review; no financial activation.
Branch: Stripe-Integration. Baseline: 4b3b28a051702a32228640ba00a56827d88cd75c.
Owner: ProInspect; proposed operational finance service owner and approval roles to be confirmed.

## Governing documents
- [Architecture and repository audit](architecture.md)
- [Payment and allocation workflows](payment-workflows.md)
- [Client, Tenant and Admin Portal contract](portal-integration.md)
- [Stripe and Google Cloud implementation runbook](implementation-runbook.md)
- [Migration, reconciliation and acceptance](migration-acceptance.md)
- [Shared finance policy](../../packages/finance/payment-policy.ts)
- [Shared transport contracts](../../packages/finance/contracts.ts)
- [Regression tests](../../tests/stripe-integration.test.ts)

This branch establishes reusable contracts and deterministic planning rules; it does not run a finance backend, apply operational migrations, activate a Stripe product, collect funds or add a public payment endpoint. A final integration must be implemented in the authoritative operational application(s), not in the public marketing runtime. The policy's hard-deny is intentional and must not be removed by a general feature toggle. Existing separately approved live servicing must remain available during migration.

Commercial source precedence: executed agreements and independent approvals first, then current operational policy, then approved catalogue, then editorial/working proposals. If these conflict, stop new acquisition and review; never silently convert historical contracts. The supplied workflow proposes a landlord-paid 2% + AUD 0.50 per rent collection; it is not authority to collect. The separate tax bank transfer is a treasury operation, not a Stripe Tax feature. Project discussions establish the three-portal requirement, not approval of particular fund flows.

Read together with [Google Cloud architecture](../GOOGLE_CLOUD_ARCHITECTURE.md), [deployment](../GOOGLE_CLOUD_DEPLOYMENT.md), [production publication](../PRODUCTION_V2_PUBLICATION.md) and [website design guide](../PUBLIC_WEBSITE_DESIGN_GUIDE.md). In a conflict, retain the stricter release and security restriction until formally resolved.

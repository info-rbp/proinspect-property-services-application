# Integration and background processing
Use the existing durable portal.outbox and workspace jobRepository. Email and scan jobs lease a single record with SKIP LOCKED, bounded attempts and two-minute expiry; failures retry with backoff or dead-letter. Completion verifies lease and immutable evidence generation/hash. Generic email content contains no sensitive case details.
scripts/development/adapters.mjs injects private PostgreSQL evidence storage, synthetic scanner, email capture, calendar and notification capture interfaces, and a Stripe SDK signature verifier with synthetic invoice retrieval. No network calls are made. Unknown scan hashes are not clean. Only approved synthetic fixture hashes can return clean/infected. Calendar and notification interfaces are development capture contracts, not complete appointment or notification workflow implementations. Those belong to later phases.
Commands (all after foundation init):
- pnpm foundation jobs: process up to 25 due jobs.
- pnpm foundation deliveries: inspect captured provider receipts.
- pnpm foundation health: inspect configured provider availability and job counts.
- pnpm foundation provider email down (or up): simulate failure; also scanner, storage, calendar, notification, stripe.
- pnpm foundation redrive JOB_ID: reset a dead-letter job only.
- pnpm foundation scan-fixture SHA256 clean (or infected): explicitly register a synthetic verdict.
- pnpm foundation invoice-fixture PATH and invoice-event PATH: load synthetic AUD invoice and signed event; requires explicit test invoice binding.
Never use real files, customer emails or provider credentials. The development capture database is not a production service. Integration tests cover idempotency, evidence integrity, unavailable providers, retries, redrive and test invoice event replay. Hosted provider credentials, scheduling service and monitoring are excluded from Phase 1 activation.

The final acceptance suite also simulates scanner, storage, calendar and notification outages, an infected verdict, concurrent leases, expiry/reclaim, stale completion and retry after worker interruption. A scan job lacking a current quarantine record is dead-lettered rather than poisoning the queue. Only an explicit synthetic redrive retries dead-letter jobs. Real calendar, notification, Stripe Checkout and disbursement workflows remain later-phase features.

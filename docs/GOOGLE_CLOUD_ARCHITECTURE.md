# ProInspect — governing Google Cloud technical architecture

The [unified production guide](UNIFIED_PRODUCTION.md) governs the consolidated release. This document records the original workstream.

**Version:** 1.0 (29 November 2026)  
**Status:** Proposed governing architecture for owner approval; implementation of this repository's public website is the first migration workstream. This document establishes defaults for future applications, not authority to activate services, migrate production data, change domains or create billable resources.

## 1. Governing principles

Public marketing, operational workspaces and specialist tools are separate applications with their own source, service identity, deployment boundary and release acceptance. Keep the customer journey coherent through approved links and explicit API contracts; do not combine unrelated systems to share a database or credentials. Build portable Node.js services/containers first, choose managed Google Cloud products by workload, and use infrastructure as code. Scale to zero for low-volume stateless services where practical. Avoid Kubernetes, VMs and duplicate storage unless a measured need justifies them. Separate development, staging and production; production identities cannot read nonproduction customer data and nonproduction has no production write authority.

## 2. Target application boundaries

| Workload | Proposed deployment | Data authority and integration |
| --- | --- | --- |
| Public property services website | Independent Cloud Run service; dedicated repository (this one) | Public editorial/catalogue, public listing/read-only photo API, signed limited enquiry submission; no operational DB |
| Core client, staff, tenant, contractor and property operations | One role/tenant-aware Cloud Run operational application initially, split by proven boundary | Authoritative properties, work instructions, accounts, access, maintenance and customer permissions; own relational store |
| Booking and inspection registration | Separate Cloud Run API/service if independent scaling/security justifies it; otherwise bounded core module | Availability, reservations, idempotency and authorisation; durable ownership of booking records |
| Property inspection execution | Independent field application/API when required | Authorised inspection records, offline sync/conflict policy, scoped media uploads |
| Report creation and signing | Separate Cloud Run application and background jobs | Report versions, generated artefacts, signatures/consent; immutable evidence and authorised delivery |
| Private document scanner | Private Cloud Run service/jobs, asynchronous processing | Restricted uploaded files and extraction results; isolated storage, malware/size limits, deletion/retention approvals |
| Subscription, billing and payment integration | Bounded operational service, separate only when warranted | Actual approved catalogue/terms, provider webhook verification, transaction reconciliation; never raw card storage in ProInspect |
| Notifications and integrations | Cloud Tasks/Pub/Sub and separate workers/jobs as needed | Delivery state and retry/idempotency; no unrestricted access to all customer records |

Names are target capability boundaries, not a claim that each existing Worker is ready to migrate or that every capability must be a separate microservice. Existing Cloudflare Workers and repositories remain operational until independently audited and accepted. Inventory each service's source, domain, data, integrations, secrets, dependencies, business owner and rollback path before migration. Avoid duplicate overlapping applications; preserve actual roles and approvals.

## 3. Platform standards

| Layer | Standard / selection criterion |
| --- | --- |
| Compute | Cloud Run services for stateless request/response; Cloud Run jobs for finite scheduled/batch work; Cloud Tasks for durable single-target work; Pub/Sub for independently consumed domain events |
| Build and release | GitHub Actions or Cloud Build with locked builds, immutable Artifact Registry digests, exact-source evidence; promote accepted digest, do not rebuild for production |
| Relational data | Cloud SQL PostgreSQL for transactional records requiring joins, integrity, transactions and reconciliation; schema and ownership by operational domain; no marketing DB |
| Object storage | Cloud Storage private buckets with uniform bucket-level access, public access prevention, signed short-lived object URLs where authorised; separate public assets from customer reports/documents; explicit lifecycle and retention |
| Identity | Evaluate Google Identity Platform or approved existing identity provider; application-level role/tenant/property authorization remains required. Staff MFA, restricted admin access, short sessions, explicit account recovery and audit. IAM service identities for machine calls, not customer accounts |
| API contracts | HTTPS JSON with schema validation, versioned contracts, least-privilege endpoints, explicit 401/403/404, timeouts, idempotency, correlation IDs and compatible changes. Prefer IAM-authenticated service-to-service Cloud Run calls where both services are on Google Cloud; signed gateway transition where existing platform remains external |
| Secrets | Secret Manager with explicit runtime identity access to named secrets/versions; rotate and audit. No service account keys or credentials in source, build args, static bundles or logs |
| Networking | External HTTPS Application Load Balancer/serverless NEG for approved public domain; Cloud Armor where justified, private ingress/IAM for operational services, VPC access only for workloads that need private data; strict origin and proxy trust |
| Background processing | Persist durable work state; bounded retries, dead-letter queues where appropriate, dedupe/outbox semantics, idempotent consumers, no reliance on HTTP container continuing after response |
| Observability | Cloud Logging structured events, Cloud Monitoring dashboards/SLOs, alert on error rate, latency, queue lag, stale backups, payment/reconciliation anomalies and spend; logs exclude PII, tokens and document contents |
| Resilience | Defined RPO/RTO and restore drills per data class; backup and recovery before migration; revision rollback for code, additive/backward-compatible database migrations, no destructive schema changes without separate approval |

## 4. Environment and security model

Use an approved Google Cloud organisation/folder and billing structure; separate dedicated projects for marketing staging and production initially. Establish analogous operational staging and production project boundaries before operational migration. Consider a shared governance/networking project only when approved. Runtime service identity per application/environment. Deployment identity is separate; use least-privilege IAM and GitHub WIF constrained to immutable repo IDs, exact trusted workflow, main ref and protected environment. Infrastructure administration and traffic approval are separate human responsibilities. Review org policy, service perimeter and IAM inherited permissions. Private staging is IAM-restricted; noindex is supplemental, not access control.

Use Australian hosting region initially Sydney (australia-southeast1); Melbourne is a potential alternate only after availability, resilience, latency and data-location assessment. Document storage/backup/processing locations including third-party integration and AI processing; never assume a region choice alone establishes compliance. Use synthetic/deidentified staging records. Classify public content, customer contact information, operational data, financial records, identity documents, access codes and legal evidence separately. Restrict access to authorized parties, verify retention/deletion obligations, audit access and use, encrypt in transit and at rest; key management decisions follow classification. Never copy private customer data into public marketing, logs or generated imagery. Public enquiries must route to the responsible operational service; sensitive tenancy documents must use authorized private flows.

## 5. Naming and contracts

Use repository/service names identifying capability and environment, e.g. proinspect-marketing-staging and proinspect-marketing-production; use versioned source SHA + immutable image digest, project/region/revision labels. Proposed public domain remains proinspect.systems. Establish distinct portal/API hostnames through a separately approved domain plan; retain existing valid deep links during transition. Do not route public website back to itself. A domain register maps every public and private hostname to owner, service, TLS/DNS, intended access and rollback. Shared code packages contain only reusable design, types, pure business rules or explicit contract schemas; no cross-service private DB calls, borrowed secrets, hidden application imports or a universal service account. Any cross-domain data exchange must have owner, contract, access rules, allowed fields, audit and failure behavior.

## 6. Delivery and release controls

Every application has build/type/domain/security checks, route and workflow acceptance, accessibility and responsive tests where applicable, integration contract tests, backup/restore evidence for stateful changes, and exact revision/source identity. Retain accepted digest, infrastructure plan, environment config references (not secret values), acceptance evidence, owner approval and rollback steps. Staging uses synthetic data and exact candidate. Production deploys tested digest with no new traffic where an existing revision exists. Promotion is explicit after hosted candidate acceptance and business approval; monitor and roll back to recorded known-good release. Use change control for service availability, pricing, statutory forms, subscription terms, leasing, payment, AI document processing and data schema changes. No automatic commercial activation or legal approval from a successful build.

## 7. Migration sequence

1. Public marketing site: portable runtime, independently verified image, private Google Cloud staging, private production candidate, owner-approved content and domain/operational integration cutover.
2. Inventory operational applications and data owners; map current sources, hosting, service-to-service contracts, authentication, tenancy permissions, provider callbacks, secrets, retention and backups. Decide retained/consolidated/specialised applications based on evidence.
3. Establish core identities, transactional storage and API contracts in dedicated operational staging; migrate with compatibility adapters and test records. Reconcile data and validate read/write semantics before transfer. Keep source operational until acceptance.
4. Migrate booking, inspections, report generation/signing and private document scanning independently with domain-specific acceptance; stage jobs and event delivery, verify media integrity and audit records, avoid duplicating customer identities or divergent authoritative records.
5. Migrate operational traffic in approved increments, reconcile payments and customer records, monitor, retain rollback and archive only after verified retention/operational acceptance. Do not delete old Workers, storage or DNS until owner approval.

## 8. Decisions and open items

Proposed defaults: Cloud Run, Sydney, separated environment projects, containerized Node runtime, GitHub WIF, immutable registry promotion, and private staging. Retaining Turnstile is an interim independent bot-protection decision; replacing it with Google reCAPTCHA requires paired backend work. Actual GCP organisation/project IDs, budgets, IAM reviewers, data retention, production network/domain plan, backend origins, identity provider, database migration design, specific application inventory, RPO/RTO, legal approval and commercial entitlements are unresolved. Do not make binding decisions for these without the responsible owner's approval.

References: https://cloud.google.com/run/docs/container-contract ; https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines ; https://cloud.google.com/run/docs/deploying ; https://cloud.google.com/run/docs/securing/ingress ; https://cloud.google.com/run/docs/configuring/services/secrets .

## Marketing publication decision — 29 November 2026

All registered V2 informational pages are reachable in production. Publication of information is separate from service and commercial activation, legal approval, indexing and live operational integrations. See PRODUCTION_V2_PUBLICATION.md for the superseding acceptance policy.

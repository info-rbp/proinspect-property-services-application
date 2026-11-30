# Unified production application

The root Dockerfile is the release image for the existing `proinspect-property-services-application` service in `europe-west1`. The GitHub integration branch is `Sprint-V.2`. The website and four workspaces share an origin. Customer navigation, staff assessment, documents and ticket conversations use server-side authorisation on each request. Standalone launchers, private staging profiles and synthetic exercises from the feature branches remain reference and development tools.

## What the branches contribute

| Source | Production integration |
| --- | --- |
| Google Cloud migration and public publication | Existing Node listener, React Router website, mobile navigation, production sitemap and contact fallback |
| Onboarding | Six versioned workflows, conditional fields, portfolio and specialist inventory, persisted drafts and review. An applicant can respond to a staff question. Verified free residential property registration requires a second staff identity and an explicitly matched property. Other sectors can complete discovery. Published catalogue entries support versioned service proposals, independent issue, applicant acceptance and an immutable agreement receipt. |
| Tenant | Invitation-bound tenancy, contextual service requests, urgent classification, replies, resolution, property contacts, availability responses, tenancy-specific notices, private evidence, issued records and help topics |
| Admin | Existing navy and teal operations design, scoped inbox, triage, onboarding assessment, quotations, work orders, scheduling, document issue and finance visibility |
| Client guide | Seven destinations. A property page brings together service instructions, shared requests, appointments, documents and invoices. A delegated client can accept or decline a quotation within their property limit. Acceptance creates one work order. |
| Stripe | Shared money and provider identity contracts. A signed invoice webhook refreshes a mapped AUD invoice using a restricted read key. Billing visibility is separate from collecting money. |

## Production configuration

Set `APP_ENV=production`, `APP_ORIGIN` to the browser-facing HTTPS origin, and `BUILD_SHA` to the released Git commit. `MARKETING_ORIGIN`, if supplied, must match. Builders can provide `--build-arg SOURCE_COMMIT=<40-character SHA>` to bind the image to its source and take precedence over a stale runtime label. Compare the fingerprint in `/api/health` with `apps/marketing/build/server/release.json` from the tested commit. Existing public indexing and enquiry settings continue to apply.

| Setting | Use |
| --- | --- |
| PORTAL_DATABASE_URL | Secret reference for the operational PostgreSQL connection. Use the Cloud SQL Unix socket or verified TLS, and size connection pools against the instance limit. |
| OIDC_ISSUER, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET | Confidential OpenID Connect client. Register the exact callback `APP_ORIGIN/auth/callback`. The provider must support authorization code, PKCE S256, signed ID tokens and discovery. |
| OIDC_MFA_ACR | Optional exact assurance value from the configured provider. Staff sessions require signed MFA evidence through this value or an `amr` entry of `mfa`. |
| EVIDENCE_BUCKET, SCANNER_ORIGIN | Private evidence bucket and authenticated scanning service. Configure both to show uploads. Files stay quarantined until the matching immutable object generation and SHA-256 receive a clean scan. |
| EMAIL_GATEWAY_ORIGIN | Authenticated transactional sender that accepts the tenant branch's idempotent delivery contract. Recipients must have verified email. |
| STRIPE_MODE, STRIPE_PLATFORM_ACCOUNT, STRIPE_READ_KEY, STRIPE_WEBHOOK_SECRET | Optional invoice reader. Use live mode in production and test mode for isolated rehearsals. Match the platform account, a restricted invoice-read key and the signing secret for `/api/stripe/webhook`. Configure invoice events listed in `apps/workspaces/stripe.mjs`. |
| PLATFORM_ORIGIN | Optional existing service for public leasing, open-home check-in, rental recovery and the signed enquiry gateway. Workspace navigation stays on this application. |

The public website and onboarding category list can operate before sign-in is configured. The database and three required OIDC settings are a group. Browser sessions use HTTP-only secure cookies on HTTPS. A successful authentication starts an applicant account. Property access comes from explicit grants that bind an identity to a particular property or tenancy. Email alone never transfers existing records.

## Operational data and handover

1. Back up the authoritative source and rehearse the two migrations and import. Map identity issuer and subject, property identifiers, active tenancies, membership history, document grants and financial references. Reconcile counts and a representative set of records before changing the authoritative writer. An empty database contains no demo users.
2. Establish the first staff identity using its verified issuer and subject. Assign property-specific `portal.property_access` grants and the required capabilities. Staff assessment and independent approval use `portal.intake_staff`. Import canonical property records or give a designated staff member property registration authority. That staff member can register a new property against its verified source reference. Each property in a portfolio application is matched independently before activation. A client grant may have service instruction, finance or approval permissions with a ceiling in AUD cents. Grant each separately. A property administrator with invitation authority can issue a 48-hour code bound to the recipient's verified email and property or tenancy. Reissuing invalidates the earlier code.
3. Use a migration owner and a separate runtime identity. Grant schema usage, table/sequence access needed for application records and restrict operational access to managed identities. Protect staff grants, identity imports, published invoice bindings and issued records from direct end-user database access. Verify backup restoration and retention on real infrastructure.
4. Run `node apps/workspaces/jobs.mjs` as a scheduled job using the same image and database. It claims bounded batches, retries delivery, and records failures for investigation. Configure private bucket access, authenticated scan and mail endpoints, lifecycle cleanup for unreferenced uploads and monitoring for expired leases, dead letters and unmatched Stripe invoices.
5. Load approved agreement text into the immutable agreement versions table and publish the matching sector catalogue entries when pricing is final. The application snapshots quoted prices, quantities, GST and terms at issue. Accepted paid proposals create a pending payment requirement. Import each supported invoice's account, mode, Stripe invoice/customer identifiers, recipient and property into `portal.stripe_invoice_bindings`. Deliver or replay the signed event after mapping. A retry reads Stripe's current invoice and deduplicates the event within its account and mode. Invoice totals and currency come from Stripe. No checkout, debit, refund or payout is initiated by the application.
6. Use the existing production build trigger for the root Dockerfile. Check the candidate's public homepage, private sign-in, release fingerprint, tenant invitation, client decision, staff MFA and a real test-provider event before customer use. Roll back the image to the previously accepted revision if necessary. Leave the additive database schemas in place during an image rollback.

## Outstanding scope

| Area | Remaining work |
| --- | --- |
| Historical records and hosting | Reconcile and import existing operational records and grants. Connect the production database, identity, mail, private storage and scanner. Exercise backups, monitoring and real-account journeys. API enablement alone does not configure these connections. |
| Commercial release | Supply final prices, products, terms, tax and funds-flow decisions. Checkout, subscription collection, rent and bond handling, transfers, refunds and payouts remain outside the invoice reader. |
| Onboarding fulfilment | Publish the actual catalogue and agreement versions to enable proposal issue. Paid activation, live availability and specialist provisioning require their authoritative integrations. Discovery completion records an assessment. Registration activates access to an independently verified property. |
| Operations | Staff can schedule recorded appointments, record work progress and issue text documents. Contractor dispatch, external calendars, imported binary report catalogues, recurring bookings and advanced specialist administration require provider or domain integration. |
| Existing service handoffs | Leasing listings, open-home check-in, rental application recovery and online enquiries continue to use their configured legacy gateway. The contact email fallback remains available. |

## Reproduce the release checks

Use a disposable local PostgreSQL database. Apply both SQL files in order with `psql -v ON_ERROR_STOP=1`. Set `WORKSPACE_TEST_DATABASE_URL` to its loopback URL. The fixtures create isolated test records.

    pnpm install --frozen-lockfile
    pnpm check
    pnpm test:workspaces
    pnpm exec playwright install chromium
    pnpm test:workspaces:browser
    MARKETING_V2_BUILT=1 pnpm test:marketing-v2

The repository also retains the focused Admin, Tenant, onboarding and finance checks. GitHub runs the unified browser journey against the assembled Linux release image.

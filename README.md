# ProInspect Property Services Application

Independent public marketing website. Source baseline: [V2 import](https://github.com/info-rbp/proinspect-property-services-application/commit/0b3bb77fff3c5148d99941d8eb57819f5720df26). The Node.js/Cloud Run migration retains the 271 sitemap entries, 208 public editorial pages, 51 redirects, Contact Us actions, service layouts and existing image assets.

## Development and verification

Use Node 22.22.x and pnpm 10.17.1.

    pnpm install --frozen-lockfile
    pnpm dev
    pnpm check
    pnpm exec playwright install chromium
    MARKETING_V2_BUILT=1 pnpm test:marketing-v2

Local server: http://127.0.0.1:5174. Development performs a build before starting; no hot reload is assumed. Runtime variables are validated at startup. Docker and Cloud Run use the same Node server and compiled assets.

    docker build -t proinspect-marketing .
    docker run --rm -p 8080:8080 -e APP_ENV=local proinspect-marketing

## Deployment and governance

See [Google Cloud deployment](docs/GOOGLE_CLOUD_DEPLOYMENT.md) and [Governing Google Cloud architecture](docs/GOOGLE_CLOUD_ARCHITECTURE.md). Initial staging and production candidate profiles are private, noindex, enquiry-disabled, and require an authorised Google Cloud project and identity configuration. No direct operational database or document storage bindings. All registered marketing pages are readable in production; commercial and operational activation and domain promotion remain separate approvals. Historical import automation has been retired; do not re-import over this repository.

The source design guide and import manifest preserve historical provenance, not current hosting instructions. Existing service and legal approval restrictions remain in force. No Google Cloud resources or domain changes are implied by merging code.

## Production publication

See [production sitemap acceptance](docs/PRODUCTION_V2_PUBLICATION.md). All top-level header items are flat links; descendants are listed within their parent pages. Contact Us uses the published business email until the signed enquiry gateway is safely configured.

## Onboarding Portal (development foundation)

The separate Node.js onboarding application in `apps/onboarding` provides six interactive planning journeys, scoped to local/private staging. Run `pnpm dev:onboarding` (port 8081) and `pnpm test:onboarding`. Build it independently with `docker build -f apps/onboarding/Dockerfile .`. The optional marketing `ONBOARDING_ORIGIN` setting enables a staging-only footer entry and allowlisted sector handover. No customer records, database access, agreements, bookings or payments are created. See [Onboarding Cloud Run implementation and integration plan](docs/ONBOARDING_CLOUD_RUN.md).

## Operational onboarding development lab

Run `ONBOARDING_LAB_DB=/tmp/proinspect-onboarding-lab.sqlite pnpm dev:onboarding:lab`, then open http://127.0.0.1:8081/lab. Synthetic sample applicant, reviewer and independent approver accounts exercise persistent drafts, requests, assessment, proposals and synthetic activation. Never enter real customer information. Local-only; hosted staging is deliberately read-only. See [operational guide](docs/ONBOARDING_OPERATIONAL_GUIDE.md), [API contracts](contracts/README.md) and [PostgreSQL migration](database/postgresql/README.md). Run `pnpm test:onboarding` and `pnpm test:onboarding:browser`.
## Tenant Portal development branch

See [Tenant Portal development release](docs/TENANT_PORTAL.md) for the independent local operational app, invitation-based tenant/admin sessions, testing, and production integration gates. The marketing release remains separate.
## Admin operations preview

Standalone synthetic operations workspace: `pnpm dev:admin` (loopback port 8082), `pnpm test:admin`, `pnpm test:admin-browser`. See [ADM-001 design and integration contract](docs/ADMIN_PORTAL.md). No operational database, authentication, production activation or marketing deployment changes.

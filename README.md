# ProInspect Property Services

The public website, onboarding, Client Portal, Tenant Portal and Admin Portal share one Node server and one Cloud Run image. The private workspaces use one PostgreSQL database and one sign-in. The public website can run while the private integrations await configuration.

| Entry | Purpose |
| --- | --- |
| / | Public website and existing service directory |
| /onboarding | Six intake journeys, saved drafts and application progress |
| /account | Sign-in and the workspaces assigned to the account |
| /client | Property portfolio, service instructions, requests, tenancies, documents, decisions and invoices |
| /tenant | Tenancy support, requests, conversations, appointments, documents and help |
| /admin | Property-scoped staff operations and separately assigned onboarding assessment |
| /api/health | Release name, build fingerprint, configured or embedded Git commit and environment |

## Run the application

Use Node 22 and the pnpm version in `package.json`.

    pnpm install --frozen-lockfile
    pnpm check
    APP_ENV=local PORT=8080 pnpm start

Build the repository-root Dockerfile for the production service. It serves every workspace on `PORT`. The original Admin, Tenant and Onboarding development commands remain available for running the branch-specific fixtures. Their servers and sample sign-ins are outside the production entry point.

## Release and verification

[Unified production guide and outstanding integrations](docs/UNIFIED_PRODUCTION.md) · [PostgreSQL migrations](database/postgresql/README.md) · [Public website design](docs/PUBLIC_WEBSITE_DESIGN_GUIDE.md) · [Finance policies](docs/finance/README.md).

GitHub verification builds the release container, rehearses both migrations, exercises cross-role workflows against PostgreSQL, and runs desktop, mobile, accessibility and public sitemap checks. The public website retains its existing contact and leasing gateways.

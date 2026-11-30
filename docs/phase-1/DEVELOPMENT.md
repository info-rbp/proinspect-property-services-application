# Isolated development runbook
Prerequisites: Node 22.22.0, pnpm 10.17.1, PostgreSQL 16 server binaries, non-root local account, Chromium via Playwright. Use only synthetic data.
From a fresh checkout of Sprint-V.3:
```sh
pnpm install --frozen-lockfile
SOURCE_COMMIT=$(git rev-parse HEAD) pnpm build
pnpm foundation init
pnpm foundation serve
```
Open http://127.0.0.1:5190. Optional DEV_HTTP_PORT, DEV_PG_PORT and DEV_PG_BINDIR select local ports and the installed PostgreSQL binary directory. Never import production environment variables. Private generated credentials reside in ignored .development/instance.json.
Use prospect, owner, agency, delegate, tenant, operations, assessor, approver, finance and administrator at example.test. Choose sign-in and obtain the current verification code with pnpm foundation mailbox EMAIL. Staff also require pnpm foundation factor EMAIL. Registration and recovery use the local issuer; recovery revokes old sessions.
Lifecycle: foundation seed (repeatable), migrate (checksum-verified), reset (destructive only to verified disposable instance), stop. The development cluster is loopback-only. Do not run reset against imported real data. If a port is occupied, stop the conflicting local instance or initialise with an unused port; never connect to a remote service.
Tests: pnpm test:foundation; pnpm exec playwright install chromium; pnpm test:foundation:browser; pnpm check. Stop the serving process before the browser suite if it occupies its port. The branch-only foundation workflow runs a clean lifecycle and dedicated suites. The existing verify workflow covers the exact container and regression suites.

## Final acceptance rehearsal
The foundation test suite creates a uniquely named temporary database on the verified disposable cluster; it applies 001 and 002, inserts legacy synthetic operational/onboarding/finance records, snapshots every original table, applies all later migrations, and compares the original rows. It tests competing allocations and actual HTTP/worker queries under separately constrained roles. The database and roles are removed in finally blocks. Browser acceptance expands real OIDC journeys to public and authenticated page families at 390, 768 and 1280 pixels and scans at mobile and desktop widths. Synthetic screenshots are CI artifacts. This is representative Chromium and automated WCAG A/AA coverage, not manual or exhaustive accessibility certification.

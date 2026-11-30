# ProInspect public website — Google Cloud Run deployment

The [unified production guide](UNIFIED_PRODUCTION.md) governs the consolidated release. This document records the original workstream.

**Status:** Proposed infrastructure and repository implementation. No Google Cloud account/project has been connected or resources provisioned. This runbook is not approval to publish the V2 review pages, activate services, enable enquiries or transfer the public domain. Baseline website: 0b3bb77fff3c5148d99941d8eb57819f5720df26 (271 sitemap entries, 207 review pages, 52 redirects).

## 1. Runtime and environment contract

The application is a Node.js 22.22.x Linux amd64 container. React Router server rendering uses the compiled server build; static assets are served only from build/client. Node listens on 0.0.0.0 and PORT (8080 default). No Worker bindings, D1/R2 or operational DB. The HTTP adapter retains allowlisted API/photo and portal handoffs, strips infrastructure authorization headers before route loaders, bounds form bodies and rejects unsafe methods. Node process is non-root; filesystem is ephemeral; logs must not include enquiry bodies, tokens, keys or applicant information.

| Setting | Staging | Production candidate |
|---|---|---|
| APP_ENV | staging | production |
| APP_ORIGIN / MARKETING_ORIGIN | Configured staging HTTPS origin | https://proinspect.systems |
| PLATFORM_ORIGIN | Optional distinct approved backend origin | Distinct approved operational origin, not proinspect.systems |
| BUILD_SHA | Exact 40-character source SHA | Same accepted source SHA |
| ENQUIRY_ENABLED / INDEXING_ENABLED | false / false | false / false |
| CLIENT_IP_MODE | disabled | disabled |
| PORT / NODE_ENV | 8080 / production | 8080 / production |
| Secret versions | None mounted | None mounted until separately approved |

The canonical business domain remains defined once in packages/marketing/site-origin.ts. Candidate hosts are non-indexed. All registered editorial pages are readable in production; publishing information does not enable operational transactions. The public-domain launch needs an explicit index policy and publication decision. A missing or invalid APP_ENV fails startup. Never use local mode in Cloud Run.

## 2. Prepare Google Cloud projects and identities

Choose distinct dedicated billing-enabled projects for marketing staging and production, with a Sydney (australia-southeast1) region initially. Confirm budgets, organization policies, and Australian data-location requirements. The Terraform bootstrap in infra/terraform/ creates API enablement, an immutable-tag Artifact Registry, two service identities, exact-repository/environment/workflow WIF, least-privilege deploy roles and an empty Secret Manager shell. Review the plan before applying. Set up separate protected Terraform state backends; do not store state or credentials in Git. Establish production service agent and grant staging registry read-only to production deployer and production Cloud Run service agent. Production reads the staging digest rather than rebuilding. The runtime service account has no general data role.

Configure GitHub environments named staging and production, restricted to main, with required reviewers and prevention of self-approval. Configure environment variables from Terraform outputs:

| GitHub environment variable | Value |
|---|---|
| GCP_PROJECT_ID | Environment's distinct real project ID |
| GCP_WIF_PROVIDER | Fully qualified Terraform provider output |
| GCP_DEPLOY_SERVICE_ACCOUNT | Environment deployer email |
| GCP_RUNTIME_SERVICE_ACCOUNT | Environment runtime identity |
| GCP_ARTIFACT_REPOSITORY | proinspect-marketing (staging) |
| GCP_STAGING_IMAGE_PREFIX | Exact staging image prefix (production) |
| APP_ORIGIN | Actual staging HTTPS origin or canonical production origin |
| PLATFORM_ORIGIN | Optional verified separate backend |

No service-account JSON key. Use OIDC short-lived credentials. Check project and service IAM for unexpected allUsers/allAuthenticatedUsers and invoker-IAM-disabled, including inherited policies. Reviewer identities get service-level staging invocation only. Confirm staging service origin after the first deployment; no public contact credentials.

## 3. Deployment procedure

1. Merge reviewed source only after exact Node and container acceptance and infrastructure validation. The historical write-enabled import workflow is retired; the original source remains in the import manifest.
2. Dispatch GitHub Actions **Google Cloud marketing release** on main with target staging. Approval-controlled workflow builds Linux amd64 image, tests local staging and production coverage and operational restrictions, pushes an immutable source/run tag, resolves digest, and deploys private proinspect-marketing-staging. The CI-only loopback proxy obtains a short-lived ID token scoped to the exact service and never exposes it to the browser or cross-origin requests. Hosted acceptance includes all new routes, redirects, representative visuals, assets, noindex, and private APIs. Unauthenticated health must return 401 or 403.
3. Verify staging evidence artifact, review screenshots/content, check actual backend read-only connectivity with test data and record exact SHA and digest. No live contact submission in staging.
4. Dispatch target production with the successful staging run ID for the same main SHA. The workflow validates evidence and deploys the same digest as a private production candidate, restricted ingress. Existing production candidate revisions receive no new traffic. The first private service necessarily has an internal revision; it is not a public launch. The workflow refuses an already-public service, so it cannot silently replace an active production website. No public IAM or domain changes.
5. Independently test the production candidate through an approved internal runner or dedicated private ingress. Validate identity, revision, health, complete production sitemap coverage and transactional rejection, actual backend/API contract, security headers, browser assets, contact disabled and logs. The hosted staging acceptance does not substitute for production candidate acceptance. Do not authorize live traffic merely because the candidate is Ready.
6. Before launch, confirm content approvals, exact operational host and its endpoint/credential policies, legal documents, actual contact process, support and rollback owner, approved production domain/HTTPS load balancer/serverless NEG, approved IAM and security policy. Enable contact/indexing only on a separately reviewed and tested candidate. Configure domain only after acceptance. Public activation needs explicit approval and a separate controlled release policy; this initial workflow does not promote traffic or enable unauthenticated invocation.

## 4. Enquiry and public data integration

Published listings and photos are fetched via the existing public HTTPS allowlist. No tokens or cookies are forwarded to the operational platform; no database access. When moving proinspect.systems, PLATFORM_ORIGIN must point to a distinct operational host, otherwise startup refuses the self-loop. Preserve the old portal/deep-link domain during migration; never forward private POST bodies or recovery tokens from marketing.

Retain Turnstile only as an independent optional bot-protection provider (not Cloudflare hosting). Production enablement requires explicit ENQUIRY_ENABLED=true, valid separate backend, exact approved origin, signed HMAC gateway key in Secret Manager, site key and backend verification, and trusted client-IP ingress. Use external Application Load Balancer custom request header X-ProInspect-Client-IP:{client_ip_address} that overwrites incoming values; Cloud Run internal-and-cloud-load-balancing ingress, default run.app URL disabled when safe, no untrusted bypass including internal ingress, and Cloud Armor/rate limits as appropriate. Do not enable trusted-lb mode based on an arbitrary X-Forwarded-For or CF-Connecting-IP header. Test forged header, invalid/missing token, wrong origin, duplicate request ID, oversized body, backend rejection and network failure with synthetic data. Approved backend stores durable enquiry and idempotency record; confirm retention/privacy and avoid raw IP in app logs. For Google-only bot protection, separately migrate both frontend and backend to reCAPTCHA; do not swap token field without backend changes.

## 5. Operational launch and rollback gates

Record project, region, revision, image digest, source, approvals, environment config and acceptance evidence. Verify actual public DNS and TLS, health, availability, latency, logs, budget limits, security, contact receipt and no unintended private paths. Preserve an accepted prior digest/revision and previous DNS routing. Only the authorized release owner changes traffic with gcloud run services update-traffic --to-revisions=<accepted-revision>=100 after verifying candidate and approvals. For rollback use recorded last known good revision; if the first cutover fails restore previous domain routing. Do not reverse data migrations by traffic rollback alone. No destructive migration of operational data in this repository.

## 6. Official technical references

- Cloud Run container contract: https://cloud.google.com/run/docs/container-contract
- Deploy revisions: https://cloud.google.com/run/docs/deploying
- WIF deployment pipelines: https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines
- Ingress: https://cloud.google.com/run/docs/securing/ingress
- Load balancer headers: https://cloud.google.com/load-balancing/docs/https
- Secrets: https://cloud.google.com/run/docs/configuring/services/secrets

## Superseding production publication decision

The owner has authorised all V2 marketing information to be reachable in production. Earlier instructions to block editorial routes are superseded by docs/PRODUCTION_V2_PUBLICATION.md. The existing Cloud Run source-deployment service can continue using APP_ENV=production and its current origin. Do not enable enquiries or indexing by changing the production mode alone. BUILD_SHA must reflect the actual deployed source, not an earlier revision.

# Google Cloud bootstrap — plan before apply

This module is a proposal, not a deployed environment. Use two dedicated, billing-enabled projects and separate protected state backends (or separate state directories before remote-state setup). Do not use the same project or state for both environments. Configure access to state separately; do not commit state, tfvars, credentials or secret values.

Run terraform init, terraform validate and terraform plan -var-file=<environment-specific-file>. Review the plan before apply. The deployer has Cloud Run developer and runtime actAs access; staging additionally has invocation and repository write. The OIDC provider trusts only this repository's immutable numeric IDs, main, the named workflow and the exact GitHub environment. No Owner/Editor roles, service account keys, public invocation or production traffic changes.

Bootstrap production first or separately create its Cloud Run service agent using the documented Google Cloud service identity process. In the staging tfvars add the exact production deploy service account and production Cloud Run service agent (service-<PROJECT_NUMBER>@serverless-robot-prod.iam.gserviceaccount.com), prefixed with serviceAccount:. Review cross-project registry read-only grants. The production deployer and service agent read the exact accepted staging image digest; no production rebuild. Keep the registry's release digests retained for rollback. The bootstrap does not create a production load balancer, custom domain, database, operational API or secret version; those require separately approved inputs.

Set GitHub environment variables from the Terraform outputs and configure required reviewers, main-only deployment branches, and prevention of self-approval. See docs/GOOGLE_CLOUD_DEPLOYMENT.md.

terraform {
  required_version = ">= 1.8, < 2.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# Apply this bootstrap separately in dedicated marketing staging and production
# projects. No Cloud Run service, public IAM binding, DNS or live secret value is
# created by this module; deployment and release approval are separate.
locals {
  apis = toset([
    "run.googleapis.com",
    "artifactregistry.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
    "secretmanager.googleapis.com",
    "cloudresourcemanager.googleapis.com",
    "logging.googleapis.com",
    "monitoring.googleapis.com"
  ])
  prefix = "marketing-${var.environment}"
  repo_id = "1476542561"
  owner_id = "235419395"
  workflow_ref = "info-rbp/proinspect-property-services-application/.github/workflows/deploy-google-cloud.yml@refs/heads/main"
}

resource "google_project_service" "api" {
  for_each           = local.apis
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_artifact_registry_repository" "marketing" {
  project       = var.project_id
  location      = var.region
  repository_id = "proinspect-marketing"
  description   = "Immutable ProInspect marketing release images"
  format        = "DOCKER"
  docker_config {
    immutable_tags = true
  }
  depends_on = [google_project_service.api]
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_service_account" "runtime" {
  project      = var.project_id
  account_id   = "${local.prefix}-runtime"
  display_name = "Marketing runtime (${var.environment})"
  depends_on   = [google_project_service.api]
}

resource "google_service_account" "deploy" {
  project      = var.project_id
  account_id   = "${local.prefix}-deploy"
  display_name = "Marketing GitHub deployer (${var.environment})"
  depends_on   = [google_project_service.api]
}

resource "google_project_iam_member" "deploy_run" {
  project = var.project_id
  role    = "roles/run.developer"
  member  = "serviceAccount:${google_service_account.deploy.email}"
}

# Dedicated marketing staging project only; grant service-scoped roles to
# individual reviewers after provisioning. No production invoker grant.
resource "google_project_iam_member" "staging_verify" {
  count   = var.environment == "staging" ? 1 : 0
  project = var.project_id
  role    = "roles/run.invoker"
  member  = "serviceAccount:${google_service_account.deploy.email}"
}

resource "google_service_account_iam_member" "act_as_runtime" {
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deploy.email}"
}

resource "google_artifact_registry_repository_iam_member" "staging_writer" {
  count      = var.environment == "staging" ? 1 : 0
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.marketing.name
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.deploy.email}"
}

resource "google_iam_workload_identity_pool" "github" {
  project                   = var.project_id
  workload_identity_pool_id = "${local.prefix}-github"
  display_name              = "Marketing GitHub ${var.environment}"
  depends_on                = [google_project_service.api]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  display_name                       = "Exact marketing release workflow"
  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
  }
  attribute_condition = "assertion.repository_id == '${local.repo_id}' && assertion.repository_owner_id == '${local.owner_id}' && assertion.ref == 'refs/heads/main' && assertion.environment == '${var.environment}' && assertion.workflow_ref == '${local.workflow_ref}'"
  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com/"
  }
}

resource "google_service_account_iam_member" "github_impersonation" {
  service_account_id = google_service_account.deploy.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.repository_id/${local.repo_id}"
}

# A production Cloud Run service may pull the exact accepted staging digest.
# Enable these grants only in staging after the production project and its
# Cloud Run service agent exist. No cross-project write or data access.
resource "google_artifact_registry_repository_iam_member" "production_reader" {
  for_each   = var.environment == "staging" ? toset(var.production_image_readers) : toset([])
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.marketing.name
  role       = "roles/artifactregistry.reader"
  member     = each.value
}

resource "google_secret_manager_secret" "enquiry" {
  project   = var.project_id
  secret_id = "marketing-enquiry-gateway"
  replication {
    auto {}
  }
  depends_on = [google_project_service.api]
  lifecycle {
    prevent_destroy = true
  }
}
# Secret contents and secret access are deliberately not provisioned. Add an
# exact secret-version binding and secretAccessor grant only after approval.

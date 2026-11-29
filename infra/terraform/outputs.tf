output "project_id" {
  value = var.project_id
}
output "workload_identity_provider" {
  value = google_iam_workload_identity_pool_provider.github.name
}
output "deploy_service_account" {
  value = google_service_account.deploy.email
}
output "runtime_service_account" {
  value = google_service_account.runtime.email
}
output "artifact_repository" {
  value = google_artifact_registry_repository.marketing.repository_id
}
output "image_prefix" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.marketing.repository_id}/proinspect-marketing"
}

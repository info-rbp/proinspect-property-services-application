#!/usr/bin/env bash
set -euo pipefail
target="${1:?staging or production required}"
[[ "${GITHUB_REPOSITORY:-}" == "info-rbp/proinspect-property-services-application" && "${GITHUB_REF:-}" == "refs/heads/main" ]] || { echo "Trusted main release required"; exit 1; }
[[ "${GITHUB_SHA:-}" =~ ^[a-f0-9]{40}$ ]]
[[ "${GCP_PROJECT_ID:-}" =~ ^[a-z][a-z0-9-]{4,28}[a-z0-9]$ ]]
[[ "${GCP_RUNTIME_SERVICE_ACCOUNT:-}" == "marketing-$target-runtime@$GCP_PROJECT_ID.iam.gserviceaccount.com" ]]
[[ "${APP_ORIGIN:-}" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?$ ]]
[[ -z "${PLATFORM_ORIGIN:-}" || "$PLATFORM_ORIGIN" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?$ ]]
[[ "${IMAGE_REF:-}" =~ ^[a-z0-9-]+-docker\.pkg\.dev/[a-z0-9-]+/[a-z0-9-]+/proinspect-marketing@sha256:[a-f0-9]{64}$ ]]
p="$(node scripts/deploy/validate-cloud-config.mjs "$target")"
service="$(jq -r .service <<< "$p")"
region="$(jq -r .region <<< "$p")"
[[ "$target" == staging || "$APP_ORIGIN" == https://proinspect.systems ]]
[[ "$target" != staging || "$APP_ORIGIN" != https://proinspect.systems ]]
APP_ENV="$target" BUILD_SHA="$GITHUB_SHA" MARKETING_ORIGIN="$APP_ORIGIN" ENQUIRY_ENABLED=false INDEXING_ENABLED=false CLIENT_IP_MODE=disabled node --input-type=module -e "import {readConfig} from './apps/marketing/server/config.mjs';readConfig();"
if [[ "$target" == staging ]]; then
 [[ "$IMAGE_REF" == "$region-docker.pkg.dev/$GCP_PROJECT_ID/${GCP_ARTIFACT_REPOSITORY:?}/proinspect-marketing@"* ]]
else
 [[ "$IMAGE_REF" == "${GCP_STAGING_IMAGE_PREFIX:?}@"* ]]
fi
existing="$(gcloud run services list --project="$GCP_PROJECT_ID" --region="$region" --filter="metadata.name=$service" --format='value(metadata.name)')"
flags=()
check_private() {
  gcloud run services get-iam-policy "$service" --project="$GCP_PROJECT_ID" --region="$region" --format=json | jq -e '[.bindings[]?.members[]? | select(.=="allUsers" or .=="allAuthenticatedUsers")] | length==0' >/dev/null
  gcloud run services describe "$service" --project="$GCP_PROJECT_ID" --region="$region" --format=json | jq -e '(.metadata.annotations["run.googleapis.com/invoker-iam-disabled"] // "false") != "true"' >/dev/null
}
if [[ -n "$existing" ]]; then
 [[ "$existing" == "$service" ]]
 # Initial conversion workflow refuses an already public/live service. A later
 # production-release policy must explicitly manage public ingress and traffic.
 check_private
 gcloud run services describe "$service" --project="$GCP_PROJECT_ID" --region="$region" --format=json | jq -e --arg target "$target" '.metadata.labels.application=="marketing" and .metadata.labels.environment==$target and ([.spec.template.spec.containers[]?.env[]? | select(.name=="ENQUIRY_ENABLED" or .name=="INDEXING_ENABLED") | .value] | all(.=="false"))' >/dev/null
 if [[ "$target" == production ]]; then flags+=(--no-traffic); fi
fi
gcloud run deploy "$service" --quiet --project="$GCP_PROJECT_ID" --region="$region" \
 --image="$IMAGE_REF" --service-account="$GCP_RUNTIME_SERVICE_ACCOUNT" --port=8080 \
 --cpu="$(jq -r .cpu <<< "$p")" --memory="$(jq -r .memory <<< "$p")" \
 --min-instances="$(jq -r .minInstances <<< "$p")" --max-instances="$(jq -r .maxInstances <<< "$p")" \
 --concurrency="$(jq -r .concurrency <<< "$p")" --timeout="$(jq -r .timeout <<< "$p")" \
 --ingress="$(jq -r .ingress <<< "$p")" --labels="source-sha=$GITHUB_SHA,application=marketing,environment=$target" \
 --update-env-vars="APP_ENV=$target,APP_ORIGIN=$APP_ORIGIN,MARKETING_ORIGIN=$APP_ORIGIN,PLATFORM_ORIGIN=${PLATFORM_ORIGIN:-},BUILD_SHA=$GITHUB_SHA,ENQUIRY_ENABLED=false,INDEXING_ENABLED=false,CLIENT_IP_MODE=disabled" \
 "${flags[@]}"
check_private
state="$(gcloud run services describe "$service" --project="$GCP_PROJECT_ID" --region="$region" --format=json)"
url="$(jq -r '.status.url' <<< "$state")"
revision="$(jq -r '.status.latestCreatedRevisionName' <<< "$state")"
[[ "$url" =~ ^https://[a-zA-Z0-9.-]+$ && "$revision" == "$service-"* ]]
[[ "$(jq -r '.status.latestReadyRevisionName' <<< "$state")" == "$revision" ]]
if [[ "$target" == production && -n "$existing" ]]; then
 jq -e --arg r "$revision" '[.status.traffic[]? | select(.revisionName==$r) | (.percent // 0)] | add // 0 | . == 0' <<< "$state" >/dev/null
fi
mkdir -p artifacts
jq -n --arg target "$target" --arg service "$service" --arg project "$GCP_PROJECT_ID" --arg region "$region" --arg revision "$revision" --arg url "$url" --arg source "$GITHUB_SHA" --arg image "$IMAGE_REF" '{target:$target,service:$service,project:$project,region:$region,revision:$revision,url:$url,source:$source,image:$image,publicTrafficApproved:false}' > artifacts/cloud-run-deployment.json
if [[ -n "${GITHUB_OUTPUT:-}" ]]; then printf 'url=%s\nrevision=%s\n' "$url" "$revision" >> "$GITHUB_OUTPUT"; fi

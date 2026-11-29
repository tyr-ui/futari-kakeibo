#!/usr/bin/env bash
# Set up one dedicated, keyless Firebase deploy identity.
# Run in Google Cloud Shell only after the repository, CI and project have been reviewed.
# No billing changes, database writes, or app deployment.
set -euo pipefail
command -v gcloud >/dev/null
command -v jq >/dev/null
pool='github-firebase-deploy'
provider='github-main'
sa='github-firebase-deploy'
role='githubFirebaseMetadata'
owner_id='298743656'
if [[ $# -ne 1 || ! "$1" =~ ^[0-9]+$ ]]; then
  echo 'Usage: bash scripts/setup-github-wif.sh <verified GitHub repository ID>' >&2
  exit 2
fi
projects=(futarikakeibo-f281b)
repos=(tyr-ui/futari-kakeibo)
repo_ids=("$1")
numbers=()
# Check project before any mutation. Stop if billing is enabled/unknown.
for project in "${projects[@]}"; do
  number="$(gcloud projects describe "$project" --format='value(projectNumber)')"
  [[ "$number" =~ ^[0-9]+$ ]]
  billing="$(gcloud billing projects describe "$project" --format='value(billingEnabled)')"
  [[ "${billing,,}" == false ]] || { echo "Billing enabled or unknown for $project. Stop; do not upgrade to Blaze." >&2; exit 1; }
  numbers+=("$number")
  printf 'Verified: %s (%s), billing disabled\n' "$project" "$number"
done
printf '\nSet up dedicated GitHub deploy permissions for this project only? Type SETUP: '
read -r approval
[[ "$approval" == SETUP ]] || exit 1
for i in "${!projects[@]}"; do
  project="${projects[i]}"
  repo="${repos[i]}"
  repo_id="${repo_ids[i]}"
  number="${numbers[i]}"
  email="$sa@$project.iam.gserviceaccount.com"
  condition="assertion.repository_owner_id == '$owner_id' && assertion.repository_id == '$repo_id' && assertion.ref == 'refs/heads/main' && assertion.workflow_ref == '$repo/.github/workflows/deploy-firebase.yml@refs/heads/main' && assertion.event_name == 'workflow_dispatch'"
  mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
  printf '\nSetting up %s / %s\n' "$project" "$repo"
  gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com cloudresourcemanager.googleapis.com --project="$project" --quiet
  if existing="$(gcloud iam workload-identity-pools providers describe "$provider" --workload-identity-pool="$pool" --location=global --project="$project" --format=json 2>/dev/null)"; then
    jq -e --arg c "$condition" '.attributeCondition == $c and .oidc.issuerUri == "https://token.actions.githubusercontent.com" and .attributeMapping == {"google.subject":"assertion.sub","attribute.repository_id":"assertion.repository_id"} and (.disabled != true)' <<<"$existing" >/dev/null
  else
    if ! gcloud iam workload-identity-pools describe "$pool" --location=global --project="$project" >/dev/null 2>&1; then
      gcloud iam workload-identity-pools create "$pool" --display-name='GitHub Firebase deploy' --location=global --project="$project" --quiet
    fi
    gcloud iam workload-identity-pools providers create-oidc "$provider" --location=global --workload-identity-pool="$pool" --project="$project" --display-name='GitHub main manual deployment' --issuer-uri='https://token.actions.githubusercontent.com' --attribute-mapping="$mapping" --attribute-condition="$condition" --quiet
  fi
  providers="$(gcloud iam workload-identity-pools providers list --workload-identity-pool="$pool" --location=global --project="$project" --format=json)"
  jq -e --arg p "/providers/$provider" 'length == 1 and (.[0].name | endswith($p))' <<<"$providers" >/dev/null
  if ! gcloud iam service-accounts describe "$email" --project="$project" >/dev/null 2>&1; then
    gcloud iam service-accounts create "$sa" --display-name='GitHub Firebase deploy only' --project="$project" --quiet
  fi
  if existing_role="$(gcloud iam roles describe "$role" --project="$project" --format=json 2>/dev/null)"; then
    jq -e '.includedPermissions == ["datastore.databases.list"] and (.deleted != true)' <<<"$existing_role" >/dev/null
  else
    gcloud iam roles create "$role" --project="$project" --title='Firebase database metadata list' --permissions='datastore.databases.list' --stage=GA --quiet
  fi
  for permission_role in roles/firebasehosting.admin roles/firebaserules.admin roles/serviceusage.apiKeysViewer roles/serviceusage.serviceUsageConsumer "projects/$project/roles/$role"; do
    gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$email" --role="$permission_role" --condition=None --quiet >/dev/null
  done
  gcloud iam service-accounts add-iam-policy-binding "$email" --project="$project" --role=roles/iam.workloadIdentityUser --member="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/$repo_id" --condition=None --quiet >/dev/null
  printf 'Completed IAM setup for %s\n' "$project"
done
printf '\nSetup finished. No app deployment was performed.\n'
for i in "${!projects[@]}"; do
  printf '%s: FIREBASE_PROJECT_NUMBER=%s\nhttps://github.com/%s/settings/variables/actions\n' "${projects[i]}" "${numbers[i]}" "${repos[i]}"
done

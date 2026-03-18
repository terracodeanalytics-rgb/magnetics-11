#!/usr/bin/env bash
set -euo pipefail

SCRIPT_NAME="$(basename "$0")"

APP_PROJECT_ID="${APP_PROJECT_ID:-${PROJECT_ID:-}}"
AI_PROJECT_ID="${AI_PROJECT_ID:-}"
APP_BILLING_ACCOUNT_ID="${APP_BILLING_ACCOUNT_ID:-}"
AI_BILLING_ACCOUNT_ID="${AI_BILLING_ACCOUNT_ID:-}"
REGION="${REGION:-us-central1}"
AI_REGION="${AI_REGION:-${REGION}}"
SERVICE_NAME="${SERVICE_NAME:-gaia-magnetics-open}"
REPO_NAME="${REPO_NAME:-gaia}"
CLAUDE_MODEL="${CLAUDE_MODEL:-claude-sonnet-4@20250514}"

usage() {
  cat <<EOF
Usage: ./${SCRIPT_NAME} [options]

Options:
  -p, --project       Infra project id (Cloud Run, Cloud Build, Artifact Registry)
  -x, --ai-project    AI project id (Vertex / Marketplace Claude)
  -r, --region        Infra region (default: us-central1)
  -q, --ai-region     AI region for Vertex (default: same as --region)
  -s, --service       Cloud Run service name (default: gaia-magnetics-open)
  -a, --repo          Artifact Registry repo name (default: gaia)
  -m, --model         Claude model id on Vertex (default: claude-sonnet-4@20250514)
  -b, --billing       Infra billing account id (credits account)
  -k, --ai-billing    AI billing account id (non-credits account)
  -h, --help          Show this help

Env vars supported:
  APP_PROJECT_ID / PROJECT_ID, AI_PROJECT_ID, REGION, AI_REGION,
  SERVICE_NAME, REPO_NAME, CLAUDE_MODEL, APP_BILLING_ACCOUNT_ID, AI_BILLING_ACCOUNT_ID
EOF
}

prompt_value() {
  local prompt_text="$1"
  local default_value="$2"
  local result=""
  if [[ -n "${default_value}" ]]; then
    read -r -p "${prompt_text} [${default_value}]: " result
    if [[ -z "${result}" ]]; then
      result="${default_value}"
    fi
  else
    while [[ -z "${result}" ]]; do
      read -r -p "${prompt_text}: " result
    done
  fi
  echo "${result}"
}

confirm_yes_no() {
  local prompt_text="$1"
  local reply=""
  read -r -p "${prompt_text} [y/N]: " reply
  [[ "${reply}" == "y" || "${reply}" == "Y" || "${reply}" == "yes" || "${reply}" == "YES" ]]
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -p|--project)
      APP_PROJECT_ID="$2"
      shift 2
      ;;
    -x|--ai-project)
      AI_PROJECT_ID="$2"
      shift 2
      ;;
    -r|--region)
      REGION="$2"
      shift 2
      ;;
    -q|--ai-region)
      AI_REGION="$2"
      shift 2
      ;;
    -s|--service)
      SERVICE_NAME="$2"
      shift 2
      ;;
    -a|--repo)
      REPO_NAME="$2"
      shift 2
      ;;
    -m|--model)
      CLAUDE_MODEL="$2"
      shift 2
      ;;
    -b|--billing)
      APP_BILLING_ACCOUNT_ID="$2"
      shift 2
      ;;
    -k|--ai-billing)
      AI_BILLING_ACCOUNT_ID="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1"
      usage
      exit 1
      ;;
  esac
done

if ! command -v gcloud >/dev/null 2>&1; then
  echo "Error: gcloud CLI is not installed or not on PATH."
  echo "Run this in Google Cloud Shell or install Google Cloud SDK first."
  exit 1
fi

if [[ -z "${APP_PROJECT_ID}" ]]; then
  APP_PROJECT_ID="$(gcloud config get-value project 2>/dev/null || true)"
fi

if [[ -z "${APP_PROJECT_ID}" ]]; then
  echo "Error: APP_PROJECT_ID is not set and no default gcloud project was found."
  echo "Set it with: gcloud config set project YOUR_PROJECT_ID"
  exit 1
fi

if [[ -z "$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null || true)" ]]; then
  echo "Error: No active gcloud account."
  echo "Authenticate with: gcloud auth login"
  exit 1
fi

echo
echo "Detected active account: $(gcloud auth list --filter=status:ACTIVE --format='value(account)' | head -n 1)"
echo "Interactive deployment setup"
echo "----------------------------"

APP_PROJECT_ID="$(prompt_value "Infra project id (Cloud Run/Build/Registry)" "${APP_PROJECT_ID}")"
AI_PROJECT_ID="$(prompt_value "AI project id (Vertex Claude)" "${AI_PROJECT_ID}")"
REGION="$(prompt_value "Region" "${REGION}")"
AI_REGION="$(prompt_value "AI region" "${AI_REGION}")"
SERVICE_NAME="$(prompt_value "Cloud Run service name" "${SERVICE_NAME}")"
REPO_NAME="$(prompt_value "Artifact Registry repo name" "${REPO_NAME}")"
CLAUDE_MODEL="$(prompt_value "Claude model id (Vertex/Marketplace)" "${CLAUDE_MODEL}")"

echo
echo "Available billing accounts (if permission is granted):"
if ! gcloud beta billing accounts list --format='table(name,displayName,open)' 2>/dev/null; then
  echo "Could not list billing accounts automatically."
fi

APP_BILLING_ACCOUNT_ID="$(prompt_value "Infra billing account id (credits account)" "${APP_BILLING_ACCOUNT_ID}")"
AI_BILLING_ACCOUNT_ID="$(prompt_value "AI billing account id (non-credits account)" "${AI_BILLING_ACCOUNT_ID}")"

echo
echo "Summary"
echo "Infra project: ${APP_PROJECT_ID}"
echo "AI project: ${AI_PROJECT_ID}"
echo "Region: ${REGION}"
echo "AI region: ${AI_REGION}"
echo "Service: ${SERVICE_NAME}"
echo "Repo: ${REPO_NAME}"
echo "Model: ${CLAUDE_MODEL}"
echo "Infra billing account: ${APP_BILLING_ACCOUNT_ID}"
echo "AI billing account: ${AI_BILLING_ACCOUNT_ID}"

if ! confirm_yes_no "Continue with deployment"; then
  echo "Deployment cancelled."
  exit 0
fi

echo "Linking infra project to credits billing account..."
gcloud beta billing projects link "${APP_PROJECT_ID}" --billing-account="${APP_BILLING_ACCOUNT_ID}"

echo "Linking AI project to non-credits billing account..."
gcloud beta billing projects link "${AI_PROJECT_ID}" --billing-account="${AI_BILLING_ACCOUNT_ID}"

echo "Setting gcloud project context to infra project..."
gcloud config set project "${APP_PROJECT_ID}" >/dev/null

IMAGE="${REGION}-docker.pkg.dev/${APP_PROJECT_ID}/${REPO_NAME}/${SERVICE_NAME}:latest"

echo "Checking billing status on infra project..."
if ! gcloud beta billing projects describe "${APP_PROJECT_ID}" --format='value(billingEnabled)' >/tmp/gaia_app_billing_state.txt 2>/dev/null; then
  echo "Warning: Could not verify billing state (insufficient permissions or billing API unavailable)."
else
  BILLING_ENABLED="$(cat /tmp/gaia_app_billing_state.txt)"
  if [[ "${BILLING_ENABLED}" != "True" ]]; then
    echo "Error: Billing is not enabled for infra project ${APP_PROJECT_ID}."
    echo "Enable billing before deployment."
    exit 1
  fi
fi

echo "Checking billing status on AI project..."
if ! gcloud beta billing projects describe "${AI_PROJECT_ID}" --format='value(billingEnabled)' >/tmp/gaia_ai_billing_state.txt 2>/dev/null; then
  echo "Warning: Could not verify AI project billing state (insufficient permissions or billing API unavailable)."
else
  BILLING_ENABLED_AI="$(cat /tmp/gaia_ai_billing_state.txt)"
  if [[ "${BILLING_ENABLED_AI}" != "True" ]]; then
    echo "Error: Billing is not enabled for AI project ${AI_PROJECT_ID}."
    echo "Enable billing before deployment."
    exit 1
  fi
fi

echo "Enabling required services..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com

echo "Enabling Vertex API in AI project..."
gcloud services enable aiplatform.googleapis.com --project="${AI_PROJECT_ID}"

echo "Ensuring Artifact Registry repository exists..."
gcloud artifacts repositories describe "${REPO_NAME}" --location="${REGION}" >/dev/null 2>&1 || \
  gcloud artifacts repositories create "${REPO_NAME}" --location="${REGION}" --repository-format=docker

echo "Granting Vertex AI access in AI project to Cloud Run runtime identity from infra project..."
APP_PROJECT_NUMBER="$(gcloud projects describe "${APP_PROJECT_ID}" --format='value(projectNumber)')"
RUNNER_SA="${APP_PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
gcloud projects add-iam-policy-binding "${AI_PROJECT_ID}" \
  --member="serviceAccount:${RUNNER_SA}" \
  --role="roles/aiplatform.user" \
  >/dev/null

echo "Submitting Cloud Build and deploying Cloud Run..."
gcloud builds submit \
  --config infra/cloudbuild.yaml \
  --substitutions _SERVICE_NAME="${SERVICE_NAME}",_REGION="${REGION}",_AI_REGION="${AI_REGION}",_AI_PROJECT="${AI_PROJECT_ID}",_IMAGE="${IMAGE}",_CLAUDE_MODEL="${CLAUDE_MODEL}" \
  .

echo "Deployment complete."
URL="$(gcloud run services describe "${SERVICE_NAME}" --region "${REGION}" --format='value(status.url)')"
echo "Service URL: ${URL}"

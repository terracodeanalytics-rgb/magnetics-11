# Bash Deployment Requirements (GAIA Magnetics)

This is everything needed for `infra/cloudshell_deploy.sh` to run successfully.
The script now prompts you interactively for all deployment values.

## 1) Runtime Environment
- Bash shell (Cloud Shell recommended)
- `gcloud` CLI available on PATH
- Network access to Google Cloud APIs

## 2) Google Cloud Project Setup
- An infra project id (Cloud Run, Cloud Build, Artifact Registry)
- An AI project id (Vertex AI Marketplace Claude)
- Billing enabled on both projects
- Active authenticated account in gcloud (`gcloud auth list`)
- Required IAM permissions:
  - `roles/run.admin`
  - `roles/cloudbuild.builds.editor`
  - `roles/artifactregistry.admin`
  - `roles/serviceusage.serviceUsageAdmin`
  - `roles/iam.serviceAccountUser` (commonly required for Cloud Run deploy)
  - Permission to link project billing accounts (`billing.resourceAssociations.create`)
  - Permission to grant IAM role in AI project (`resourcemanager.projects.setIamPolicy`)

## 3) Required GCP APIs
The script enables these automatically:
- `run.googleapis.com`
- `cloudbuild.googleapis.com`
- `artifactregistry.googleapis.com`
- `aiplatform.googleapis.com`

## 4) Files Expected In Repo
- `infra/cloudbuild.yaml`
- `app/Dockerfile`
- app source under `app/`

## 5) Optional/Configurable Inputs
You can pass these as flags or environment variables, but the script will still prompt and let you confirm/edit:
- `APP_PROJECT_ID`/`PROJECT_ID` or `--project`
- `AI_PROJECT_ID` or `--ai-project`
- `REGION` or `--region` (default: `us-central1`)
- `AI_REGION` or `--ai-region` (default: same as `REGION`)
- `SERVICE_NAME` or `--service` (default: `gaia-magnetics-open`)
- `REPO_NAME` or `--repo` (default: `gaia`)
- `CLAUDE_MODEL` or `--model` (default: `claude-sonnet-4@20250514`)
- `APP_BILLING_ACCOUNT_ID` or `--billing` (infra billing, credits)
- `AI_BILLING_ACCOUNT_ID` or `--ai-billing` (AI billing, non-credits)

## 6) Vertex AI / Marketplace Notes
- Claude usage is configured through Vertex AI Marketplace in this project.
- Charges apply to the AI project billing account.
- Script links infra project and AI project to separate billing account IDs that you provide.
- If your Marketplace subscription exposes a different model ID, override `CLAUDE_MODEL`.

## 7) Run Command
```bash
chmod +x infra/cloudshell_deploy.sh
./infra/cloudshell_deploy.sh --project YOUR_PROJECT_ID

# with explicit split billing inputs
./infra/cloudshell_deploy.sh \
  --project YOUR_INFRA_PROJECT_ID \
  --ai-project YOUR_AI_PROJECT_ID \
  --billing YOUR_CREDITS_BILLING_ID \
  --ai-billing YOUR_NON_CREDITS_BILLING_ID
```

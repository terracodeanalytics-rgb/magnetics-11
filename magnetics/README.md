# Terracode Analytics - GAIA Magnetics Open Edition

Full-feature magnetics app with AI report generation and AI PPTX generation (Claude Sonnet on Vertex AI Marketplace), built without app-level billing or account access.

## Included Features
- Raw and corrected data upload
- Corrections: diurnal, IGRF removal, spike/noise, heading, lag
- Prediction: kriging, ML, hybrid
- Processing options: multi-line support, EMAG2 blend, uncertainty map, RTP, analytic signal
- Visual outputs: heatmap and contour maps
- AI features: report generation + presentation slide-plan generation (Claude Sonnet)
- Exports: CSV, PNG, PDF, GeoJSON, KML, XYZ, PPTX

## Branding
- Engine: `GAIA`
- Company: `Terracode Analytics`
- Uses provided assets for favicon and logo:
  - `app/app/static/favicon.png`
  - `app/app/static/logo-dark.png`

## Local Run
```bash
cd app
python -m venv .venv
source .venv/bin/activate  # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8080
```
Open: `http://localhost:8080`

## Claude Sonnet Setup (Google Cloud Marketplace)
This app is configured for Claude through Vertex AI / Google Marketplace.

Set environment variables for local testing:
```bash
export AI_PROVIDER="vertex_claude"                     # PowerShell: $env:AI_PROVIDER="vertex_claude"
export GOOGLE_CLOUD_PROJECT="your_project_id"          # PowerShell: $env:GOOGLE_CLOUD_PROJECT="your_project_id"
export GOOGLE_CLOUD_REGION="us-central1"               # PowerShell: $env:GOOGLE_CLOUD_REGION="us-central1"
export CLAUDE_MODEL="claude-sonnet-4@20250514"         # PowerShell: $env:CLAUDE_MODEL="claude-sonnet-4@20250514"
```

Billing is handled by your GCP project billing account. No direct Anthropic API key is required in this setup.

Important: GCP cannot split billing accounts per service within one project. To keep infra on a credits billing account and AI on a non-credits billing account, use two projects (infra project + AI project).

If Vertex variables are missing, the app uses a deterministic fallback for report and slide-plan generation.

## Google Cloud Shell Deploy (Cloud Run)
1. Set your active project in Cloud Shell:
```bash
gcloud config set project YOUR_PROJECT_ID
```

2. Deploy:
```bash
chmod +x infra/cloudshell_deploy.sh
./infra/cloudshell_deploy.sh --project app-01-488817
```
The script prompts for region, service, repo, model, and billing account ID, then links the project to that billing account before deployment.
It now prompts for:
- Infra project + infra billing account (credits)
- AI project + AI billing account (non-credits)
- Regions, model, service, and repo

It deploys Cloud Run in the infra project, configures AI calls to Vertex in the AI project, and grants cross-project IAM needed for runtime inference.

Preflight checklist for Bash deployment:
- `infra/BASH_DEPLOY_REQUIREMENTS.md`

## API Summary
- `POST /api/projects`
- `GET /api/projects`
- `POST /api/projects/{project_id}/upload?kind=raw|corrected`
- `POST /api/runs`
- `GET /api/runs/{run_id}`
- `POST /api/ai/report`
- `POST /api/ai/slide-plan`
- `POST /api/exports`
- `GET /api/exports/download/{run_id}/{ext}`

## Input CSV Format
Required columns:
- `x`
- `y`
- `mag`

Optional:
- `line`

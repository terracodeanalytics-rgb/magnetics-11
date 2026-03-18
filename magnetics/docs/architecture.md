# Architecture Overview

## Runtime
- Single service FastAPI app on Cloud Run
- Static frontend served from FastAPI
- Local sqlite metadata store for projects and runs
- File artifact directories for raw, processed, and exports

## Core Modules
- `app/app/routers/projects.py`: project create/list/upload
- `app/app/routers/processing.py`: GAIA processing runs
- `app/app/routers/ai.py`: Claude Sonnet report and slide-plan
- `app/app/routers/exports.py`: file export and download

## Services
- `services/processing.py`: correction + prediction + map generation
- `services/ai.py`: Anthropic Claude Sonnet integration and fallback
- `services/exporters.py`: CSV/PNG/PDF/GeoJSON/KML/XYZ/PPTX
- `services/storage.py`: upload and path management

## AI Design
- Report generation and slide-plan generation use Claude Sonnet through Vertex AI Marketplace
- PPTX export uses a two-step flow:
  1. Generate structured slide plan JSON
  2. Render `.pptx` with `python-pptx`

## Deployment
- `infra/cloudbuild.yaml`: image build, push, deploy to Cloud Run
- `infra/cloudshell_deploy.sh`: Cloud Shell automation script

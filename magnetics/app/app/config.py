import os
from pathlib import Path

APP_NAME = "Terracode Analytics - GAIA Magnetics"
ENGINE_NAME = "GAIA"
COMPANY_NAME = "Terracode Analytics"

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
PROCESSED_DIR = DATA_DIR / "processed"
EXPORT_DIR = DATA_DIR / "exports"
DB_PATH = DATA_DIR / "gaia.db"

AI_PROVIDER = os.getenv("AI_PROVIDER", "vertex_claude")
GOOGLE_CLOUD_PROJECT = os.getenv("GOOGLE_CLOUD_PROJECT", "")
GOOGLE_CLOUD_REGION = os.getenv("GOOGLE_CLOUD_REGION", "us-central1")
CLAUDE_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4@20250514")

for directory in [DATA_DIR, RAW_DIR, PROCESSED_DIR, EXPORT_DIR]:
    directory.mkdir(parents=True, exist_ok=True)

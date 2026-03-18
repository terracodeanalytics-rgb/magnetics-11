import shutil
from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

from app.config import EXPORT_DIR, PROCESSED_DIR, RAW_DIR


def save_upload(project_id: str, upload: UploadFile, bucket: str = "raw") -> str:
    extension = Path(upload.filename or "dataset.csv").suffix or ".csv"
    filename = f"{project_id}_{uuid4().hex}{extension}"
    base_dir = RAW_DIR if bucket == "raw" else PROCESSED_DIR
    target = base_dir / filename

    with target.open("wb") as out:
        shutil.copyfileobj(upload.file, out)
    return str(target)


def export_path(run_id: str, extension: str) -> Path:
    return EXPORT_DIR / f"{run_id}.{extension}"


def processed_run_dir(run_id: str) -> Path:
    path = PROCESSED_DIR / run_id
    path.mkdir(parents=True, exist_ok=True)
    return path

import json
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.db import get_conn
from app.schemas import ExportRequest
from app.services.ai import generate_report, generate_slide_plan
from app.services.exporters import to_csv, to_geojson, to_kml, to_pdf, to_png, to_pptx, to_xyz
from app.services.storage import export_path

router = APIRouter(prefix="/api/exports", tags=["exports"])


def _run_output(run_id: str) -> dict:
    with get_conn() as conn:
        row = conn.execute("SELECT output_json FROM runs WHERE id = ?", (run_id,)).fetchone()
    if not row or not row["output_json"]:
        raise HTTPException(status_code=404, detail="Processed run not found")
    return json.loads(row["output_json"])


@router.post("")
def create_export(payload: ExportRequest) -> dict:
    output = _run_output(payload.run_id)
    ext = payload.export_type
    target = export_path(payload.run_id, ext)

    if ext == "csv":
        path = to_csv(output, target)
    elif ext == "png":
        path = to_png(output, target)
    elif ext == "geojson":
        path = to_geojson(output, target)
    elif ext == "kml":
        path = to_kml(output, target)
    elif ext == "xyz":
        path = to_xyz(output, target)
    elif ext == "pdf":
        report = generate_report(output, "technical")
        path = to_pdf(report, target)
    elif ext == "pptx":
        slide_plan = generate_slide_plan(output, "GAIA Magnetics Presentation")
        path = to_pptx(slide_plan, output, target)
    else:
        raise HTTPException(status_code=400, detail="Unsupported export type")

    return {"run_id": payload.run_id, "export_type": ext, "file": path, "download_url": f"/api/exports/download/{payload.run_id}/{ext}"}


@router.get("/download/{run_id}/{ext}")
def download_export(run_id: str, ext: str):
    file_path = export_path(run_id, ext)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Export not found")
    return FileResponse(path=str(file_path), filename=file_path.name)

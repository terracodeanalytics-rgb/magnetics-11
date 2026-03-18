import json
from pathlib import Path
import uuid

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from app.db import get_conn, utc_now_iso
from app.schemas import RunRecord, RunRequest
from app.services.processing import run_processing
from app.services.storage import processed_run_dir

router = APIRouter(prefix="/api/runs", tags=["processing"])


def _attach_asset_urls(run_id: str, output: dict | None) -> dict | None:
    if not output:
        return output
    out = dict(output)
    out["heatmap_url"] = f"/api/runs/{run_id}/asset/heatmap"
    out["contour_url"] = f"/api/runs/{run_id}/asset/contour"
    return out


@router.post("", response_model=RunRecord)
def create_run(payload: RunRequest) -> RunRecord:
    run_id = uuid.uuid4().hex
    created = utc_now_iso()

    with get_conn() as conn:
        project = conn.execute("SELECT * FROM projects WHERE id = ?", (payload.project_id,)).fetchone()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        input_file = project["corrected_file"] or project["raw_file"]
        if not input_file:
            raise HTTPException(status_code=400, detail="Upload a dataset before processing")

        conn.execute(
            "INSERT INTO runs (id, project_id, method, options_json, status, output_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                run_id,
                payload.project_id,
                payload.method,
                payload.options.model_dump_json(),
                "running",
                None,
                created,
            ),
        )
        conn.commit()

        try:
            output = run_processing(
                input_file=input_file,
                method=payload.method,
                options=payload.options.model_dump(),
                output_dir=processed_run_dir(run_id),
                column_map=payload.column_map.model_dump() if payload.column_map else None,
            )
        except ValueError as exc:
            conn.execute("UPDATE runs SET status = ? WHERE id = ?", ("failed", run_id))
            conn.commit()
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        conn.execute(
            "UPDATE runs SET status = ?, output_json = ? WHERE id = ?",
            ("completed", json.dumps(output), run_id),
        )
        conn.commit()

    return RunRecord(
        id=run_id,
        project_id=payload.project_id,
        method=payload.method,
        status="completed",
        created_at=created,
        output=_attach_asset_urls(run_id, output),
    )


@router.get("/{run_id}", response_model=RunRecord)
def get_run(run_id: str) -> RunRecord:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Run not found")

    output = json.loads(row["output_json"]) if row["output_json"] else None
    return RunRecord(
        id=row["id"],
        project_id=row["project_id"],
        method=row["method"],
        status=row["status"],
        created_at=row["created_at"],
        output=_attach_asset_urls(run_id, output),
    )


@router.get("/{run_id}/asset/{asset}")
def run_asset(run_id: str, asset: str):
    with get_conn() as conn:
        row = conn.execute("SELECT output_json FROM runs WHERE id = ?", (run_id,)).fetchone()
    if not row or not row["output_json"]:
        raise HTTPException(status_code=404, detail="Run not found")

    output = json.loads(row["output_json"])
    if asset == "heatmap":
        path = output.get("heatmap_png")
    elif asset == "contour":
        path = output.get("contour_png")
    else:
        raise HTTPException(status_code=404, detail="Unknown asset")

    if not path or not Path(path).exists():
        raise HTTPException(status_code=404, detail="Asset not found")

    return FileResponse(path=path)

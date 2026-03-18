import uuid

from fastapi import APIRouter, File, HTTPException, UploadFile

from app.db import get_conn, utc_now_iso
from app.schemas import Project, ProjectCreate, ProjectUpdate
from app.services.storage import save_upload

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.post("", response_model=Project)
def create_project(payload: ProjectCreate) -> Project:
    project_id = uuid.uuid4().hex
    created = utc_now_iso()

    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO projects (id, name, created_at, description, survey_type, data_kind, raw_file, corrected_file)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                project_id,
                payload.name,
                created,
                payload.description,
                payload.survey_type,
                payload.data_kind,
                None,
                None,
            ),
        )
        conn.commit()

    return Project(
        id=project_id,
        name=payload.name,
        created_at=created,
        description=payload.description,
        survey_type=payload.survey_type,
        data_kind=payload.data_kind,
        status="Draft",
    )


@router.get("", response_model=list[Project])
def list_projects() -> list[Project]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT
              p.*,
              (
                SELECT r.status
                FROM runs r
                WHERE r.project_id = p.id
                ORDER BY r.created_at DESC
                LIMIT 1
              ) AS latest_run_status
            FROM projects p
            ORDER BY p.created_at DESC
            """
        ).fetchall()

    out = []
    for row in rows:
        record = dict(row)
        latest = record.pop("latest_run_status", None)
        if latest == "completed":
            status = "Complete"
        elif latest in {"running", "failed"}:
            status = "Active"
        elif record.get("raw_file") or record.get("corrected_file"):
            status = "Active"
        else:
            status = "Draft"
        record["status"] = status
        out.append(Project(**record))
    return out


@router.patch("/{project_id}", response_model=Project)
def update_project(project_id: str, payload: ProjectUpdate) -> Project:
    with get_conn() as conn:
        project = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        updates = payload.model_dump(exclude_unset=True)
        if updates:
            cols = []
            values = []
            for k, v in updates.items():
                cols.append(f"{k} = ?")
                values.append(v)
            values.append(project_id)
            conn.execute(f"UPDATE projects SET {', '.join(cols)} WHERE id = ?", values)
            conn.commit()

        row = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()

    return Project(**dict(row), status="Active")


@router.post("/{project_id}/upload")
def upload_project_file(project_id: str, file: UploadFile = File(...), kind: str = "raw") -> dict:
    if kind not in {"raw", "corrected"}:
        raise HTTPException(status_code=400, detail="kind must be raw or corrected")

    with get_conn() as conn:
        project = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if not project:
            raise HTTPException(status_code=404, detail="Project not found")

        stored = save_upload(project_id, file, bucket="raw")
        field = "raw_file" if kind == "raw" else "corrected_file"
        conn.execute(f"UPDATE projects SET {field} = ? WHERE id = ?", (stored, project_id))
        conn.commit()

    return {"project_id": project_id, "file": stored, "kind": kind}

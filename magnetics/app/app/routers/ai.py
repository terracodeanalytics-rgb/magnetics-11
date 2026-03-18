import json
from pathlib import Path

from fastapi import APIRouter, HTTPException

from app.db import get_conn
from app.schemas import AIAssistantRequest, AIPptxRequest, AIReportRequest
from app.services.ai import generate_assistant_reply, generate_report, generate_slide_plan

router = APIRouter(prefix="/api/ai", tags=["ai"])


def _run_output(run_id: str) -> dict:
    with get_conn() as conn:
        row = conn.execute("SELECT output_json FROM runs WHERE id = ?", (run_id,)).fetchone()
    if not row or not row["output_json"]:
        raise HTTPException(status_code=404, detail="Processed run not found")
    return json.loads(row["output_json"])


@router.post("/report")
def ai_report(payload: AIReportRequest) -> dict:
    output = _run_output(payload.run_id)
    report = generate_report(output, payload.audience)

    report_path = Path(output["metadata_json"]).parent / "ai_report.md"
    report_path.write_text(report, encoding="utf-8")
    return {"run_id": payload.run_id, "report": report, "report_file": str(report_path)}


@router.post("/slide-plan")
def ai_slide_plan(payload: AIPptxRequest) -> dict:
    output = _run_output(payload.run_id)
    slide_plan = generate_slide_plan(output, payload.title)

    plan_path = Path(output["metadata_json"]).parent / "slide_plan.json"
    plan_path.write_text(json.dumps(slide_plan, indent=2), encoding="utf-8")
    return {"run_id": payload.run_id, "slide_plan": slide_plan, "slide_plan_file": str(plan_path)}


@router.post("/assistant")
def ai_assistant(payload: AIAssistantRequest) -> dict:
    run_output = _run_output(payload.run_id) if payload.run_id else None
    reply = generate_assistant_reply(payload.prompt, payload.step, run_output)
    return {"reply": reply}

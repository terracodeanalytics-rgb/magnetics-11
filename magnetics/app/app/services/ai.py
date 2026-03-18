import json
from typing import Any

try:
    from anthropic import AnthropicVertex
except ImportError:  # pragma: no cover
    AnthropicVertex = None

from app.config import (
    AI_PROVIDER,
    CLAUDE_MODEL,
    COMPANY_NAME,
    ENGINE_NAME,
    GOOGLE_CLOUD_PROJECT,
    GOOGLE_CLOUD_REGION,
)


def _client() -> Any | None:
    if AI_PROVIDER != "vertex_claude":
        return None
    if not GOOGLE_CLOUD_PROJECT:
        return None
    if AnthropicVertex is None:
        return None
    return AnthropicVertex(project_id=GOOGLE_CLOUD_PROJECT, region=GOOGLE_CLOUD_REGION)


def _safe_json_parse(text: str) -> dict[str, Any]:
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return {"slides": [{"title": "GAIA Summary", "bullets": [text[:300]]}]}


def generate_report(run_output: dict[str, Any], audience: str) -> str:
    client = _client()
    prompt = (
        f"You are a geophysics analyst for {COMPANY_NAME}. "
        f"Write a concise {audience} report for the {ENGINE_NAME} magnetic processing run. "
        "Use sections: Executive Summary, Corrections Applied, Interpretation, Confidence, Recommendations. "
        f"Run data: {json.dumps(run_output)}"
    )

    if client is None:
        summary = run_output.get("summary", {})
        return (
            "# GAIA Magnetics Technical Report\n\n"
            "## Executive Summary\n"
            f"Processed using method `{run_output.get('method', 'unknown')}` with mean field "
            f"{summary.get('surface_mean', 0):.2f} nT.\n\n"
            "## Corrections Applied\n"
            f"{run_output.get('correction_report', {})}\n\n"
            "## Interpretation\n"
            "Magnetic anomalies show structured variation suitable for follow-up targeting.\n\n"
            "## Confidence\n"
            f"Average uncertainty index: {summary.get('uncertainty_mean', 0):.3f}.\n\n"
            "## Recommendations\n"
            "Prioritize high-gradient anomaly zones and validate with field data."
        )

    response = client.messages.create(
        model=CLAUDE_MODEL,
        max_tokens=1200,
        temperature=0.2,
        messages=[{"role": "user", "content": prompt}],
    )
    text_blocks = [c.text for c in response.content if hasattr(c, "text")]
    return "\n".join(text_blocks)


def generate_slide_plan(run_output: dict[str, Any], title: str) -> dict[str, Any]:
    client = _client()
    prompt = (
        "Create a JSON presentation plan only. "
        "Return object with key slides: array of 6-10 slides, each with title and bullets list (3-5). "
        f"Context title: {title}. Run output: {json.dumps(run_output)}"
    )

    if client is None:
        return {
            "slides": [
                {
                    "title": title,
                    "bullets": [
                        "Terracode Analytics - GAIA Magnetics",
                        f"Method: {run_output.get('method', 'hybrid')}",
                        "Includes corrections, predictions, uncertainty, and maps",
                    ],
                },
                {
                    "title": "Key Findings",
                    "bullets": [
                        f"Mean magnetic response: {run_output.get('summary', {}).get('surface_mean', 0):.2f} nT",
                        "Anomaly trends identified across survey lines",
                        "Confidence map highlights stable anomaly cores",
                    ],
                },
            ]
        }

    response = client.messages.create(
        model=CLAUDE_MODEL,
        max_tokens=1000,
        temperature=0.2,
        messages=[{"role": "user", "content": prompt}],
    )
    text = "\n".join([c.text for c in response.content if hasattr(c, "text")])
    return _safe_json_parse(text)


def generate_assistant_reply(prompt: str, step: str | None, run_output: dict[str, Any] | None) -> str:
    client = _client()
    context = {
        "step": step,
        "run_output": run_output,
    }
    full_prompt = (
        f"You are GAIA assistant for {COMPANY_NAME}. "
        "Answer clearly for non-technical users and keep guidance practical. "
        f"Context: {json.dumps(context)}. "
        f"User question: {prompt}"
    )

    if client is None:
        return (
            "GAIA Assistant: Based on your current step, proceed with valid column mapping, then run analysis. "
            "If uncertainty is high, reduce spacing and review corrections before exporting."
        )

    response = client.messages.create(
        model=CLAUDE_MODEL,
        max_tokens=600,
        temperature=0.2,
        messages=[{"role": "user", "content": full_prompt}],
    )
    text_blocks = [c.text for c in response.content if hasattr(c, "text")]
    return "\n".join(text_blocks)

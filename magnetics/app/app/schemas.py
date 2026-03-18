from typing import Any

from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = None
    survey_type: str | None = None
    data_kind: str | None = None


class ProjectUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    survey_type: str | None = None
    data_kind: str | None = None


class Project(BaseModel):
    id: str
    name: str
    created_at: str
    description: str | None = None
    survey_type: str | None = None
    data_kind: str | None = None
    status: str = "Draft"
    raw_file: str | None = None
    corrected_file: str | None = None


class ProcessingOptions(BaseModel):
    diurnal_correction: bool = True
    igrf_removal: bool = True
    spike_noise_removal: bool = True
    heading_correction: bool = True
    lag_correction: bool = True
    kriging_prediction: bool = True
    ml_prediction_xgboost: bool = True
    hybrid_prediction: bool = True
    multi_line_processing: bool = True
    blend_with_emag2: bool = False
    uncertainty_map: bool = True
    reduction_to_pole: bool = False
    analytic_signal: bool = False
    output_spacing: float | None = Field(default=None, gt=0)


class ColumnMapping(BaseModel):
    x: str = Field(min_length=1)
    y: str = Field(min_length=1)
    mag: str = Field(min_length=1)
    line: str | None = None


class RunRequest(BaseModel):
    project_id: str
    method: str = Field(default="hybrid", pattern="^(kriging|ml|hybrid)$")
    options: ProcessingOptions
    column_map: ColumnMapping | None = None


class RunRecord(BaseModel):
    id: str
    project_id: str
    method: str
    status: str
    created_at: str
    output: dict[str, Any] | None = None


class AIReportRequest(BaseModel):
    run_id: str
    audience: str = "technical"


class AIPptxRequest(BaseModel):
    run_id: str
    title: str = "GAIA Magnetics Analysis"


class AIAssistantRequest(BaseModel):
    prompt: str = Field(min_length=2, max_length=2000)
    step: str | None = None
    run_id: str | None = None


class ExportRequest(BaseModel):
    run_id: str
    export_type: str = Field(pattern="^(csv|png|pdf|geojson|kml|xyz|pptx)$")

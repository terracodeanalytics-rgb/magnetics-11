from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from app.config import APP_NAME
from app.db import init_db
from app.routers.ai import router as ai_router
from app.routers.exports import router as exports_router
from app.routers.health import router as health_router
from app.routers.processing import router as processing_router
from app.routers.projects import router as projects_router

app = FastAPI(title=APP_NAME, version="0.1.0")

BASE_DIR = Path(__file__).resolve().parent
app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))


def render_page(request: Request, template_name: str, page_title: str):
    return templates.TemplateResponse(
        template_name,
        {
            "request": request,
            "app_name": APP_NAME,
            "page_title": page_title,
        },
    )


@app.on_event("startup")
def startup() -> None:
    init_db()


@app.get("/", response_class=HTMLResponse)
def index(request: Request):
    return render_page(request, "dashboard.html", "Dashboard")


@app.get("/dashboard", response_class=HTMLResponse)
def dashboard(request: Request):
    return render_page(request, "dashboard.html", "Dashboard")


@app.get("/step/1", response_class=HTMLResponse)
def step1(request: Request):
    return render_page(request, "step1_setup.html", "Step 1 - Project Setup")


@app.get("/step/2", response_class=HTMLResponse)
def step2(request: Request):
    return render_page(request, "step2_upload.html", "Step 2 - Data Upload")


@app.get("/step/3", response_class=HTMLResponse)
def step3(request: Request):
    return render_page(request, "step3_corrections.html", "Step 3 - Corrections")


@app.get("/step/4", response_class=HTMLResponse)
def step4(request: Request):
    return render_page(request, "step4_analysis.html", "Step 4 - Analysis Config")


@app.get("/step/5", response_class=HTMLResponse)
def step5(request: Request):
    return render_page(request, "step5_results.html", "Step 5 - Visualisations")


@app.get("/step/6", response_class=HTMLResponse)
def step6(request: Request):
    return render_page(request, "step6_ai.html", "Step 6 - Report Builder")


@app.get("/step/7", response_class=HTMLResponse)
def step7(request: Request):
    return render_page(request, "step7_export.html", "Step 7 - Export")


app.include_router(health_router)
app.include_router(projects_router)
app.include_router(processing_router)
app.include_router(ai_router)
app.include_router(exports_router)

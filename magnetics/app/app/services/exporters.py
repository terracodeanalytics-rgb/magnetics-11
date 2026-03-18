import json
from pathlib import Path

import numpy as np
import pandas as pd
from pptx import Presentation
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from app.config import COMPANY_NAME, ENGINE_NAME


def to_csv(run_output: dict, target: Path) -> str:
    source = Path(run_output["corrected_csv"])
    df = pd.read_csv(source)
    df.to_csv(target, index=False)
    return str(target)


def to_png(run_output: dict, target: Path) -> str:
    source = Path(run_output["heatmap_png"])
    target.write_bytes(source.read_bytes())
    return str(target)


def to_pdf(report_text: str, target: Path) -> str:
    c = canvas.Canvas(str(target), pagesize=letter)
    width, height = letter
    y = height - 50

    c.setFont("Helvetica-Bold", 13)
    c.drawString(40, y, f"{COMPANY_NAME} - {ENGINE_NAME} Report")
    y -= 30
    c.setFont("Helvetica", 10)

    for line in report_text.splitlines():
        if y < 50:
            c.showPage()
            c.setFont("Helvetica", 10)
            y = height - 50
        c.drawString(40, y, line[:120])
        y -= 14

    c.save()
    return str(target)


def to_geojson(run_output: dict, target: Path) -> str:
    df = pd.read_csv(run_output["corrected_csv"])
    features = []
    for _, row in df.iterrows():
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Point", "coordinates": [float(row["x"]), float(row["y"])]},
                "properties": {"mag": float(row["mag"]), "line": int(row["line"])},
            }
        )
    data = {"type": "FeatureCollection", "features": features}
    target.write_text(json.dumps(data), encoding="utf-8")
    return str(target)


def to_kml(run_output: dict, target: Path) -> str:
    df = pd.read_csv(run_output["corrected_csv"])
    lines = [
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
        "<kml xmlns=\"http://www.opengis.net/kml/2.2\"><Document>",
    ]
    for _, row in df.iterrows():
        lines.append(
            "<Placemark><name>Mag Point</name><Point><coordinates>"
            f"{float(row['x'])},{float(row['y'])},0"
            "</coordinates></Point></Placemark>"
        )
    lines.append("</Document></kml>")
    target.write_text("\n".join(lines), encoding="utf-8")
    return str(target)


def to_xyz(run_output: dict, target: Path) -> str:
    df = pd.read_csv(run_output["corrected_csv"])
    df[["x", "y", "mag"]].to_csv(target, sep=" ", header=False, index=False)
    return str(target)


def to_pptx(slide_plan: dict, run_output: dict, target: Path) -> str:
    prs = Presentation()

    title_slide = prs.slides.add_slide(prs.slide_layouts[0])
    title_slide.shapes.title.text = f"{COMPANY_NAME} - {ENGINE_NAME}"
    title_slide.placeholders[1].text = "Magnetics Analysis Presentation"

    for slide in slide_plan.get("slides", []):
        s = prs.slides.add_slide(prs.slide_layouts[1])
        s.shapes.title.text = slide.get("title", "GAIA Slide")
        body = s.shapes.placeholders[1].text_frame
        body.clear()
        for point in slide.get("bullets", []):
            p = body.add_paragraph()
            p.text = str(point)
            p.level = 0

    image_slide = prs.slides.add_slide(prs.slide_layouts[5])
    image_slide.shapes.title.text = "Predicted Heatmap"
    image_slide.shapes.add_picture(run_output["heatmap_png"], 60, 120, width=600)

    prs.save(str(target))
    return str(target)


def read_run_metadata(path: str) -> dict:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def read_optional_surface(path: str) -> np.ndarray:
    return np.load(path)

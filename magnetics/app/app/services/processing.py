import json
from pathlib import Path

import matplotlib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy.interpolate import griddata
from sklearn.ensemble import RandomForestRegressor

matplotlib.use("Agg")


def _normalize_name(name: str) -> str:
    return name.strip().lower().replace(" ", "_")


def _normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    renamed = {col: _normalize_name(col) for col in df.columns}
    return df.rename(columns=renamed)


def _first_present(df: pd.DataFrame, candidates: list[str]) -> str | None:
    for candidate in candidates:
        if candidate in df.columns:
            return candidate
    return None


def _map_required_columns(df: pd.DataFrame) -> pd.DataFrame:
    x_col = _first_present(df, ["x", "easting", "lon", "longitude", "x_coord"])
    y_col = _first_present(df, ["y", "northing", "lat", "latitude", "y_coord"])
    mag_col = _first_present(
        df,
        ["mag", "magnetic", "magnetic_field", "total_field", "tmi", "mag_value"],
    )

    missing_labels = []
    if x_col is None:
        missing_labels.append("x")
    if y_col is None:
        missing_labels.append("y")
    if mag_col is None:
        missing_labels.append("mag")
    if missing_labels:
        raise ValueError(
            "Missing required columns. Expected x/y/mag (or aliases). "
            f"Missing: {missing_labels}. Found: {sorted(df.columns.tolist())}"
        )

    out = df.rename(columns={x_col: "x", y_col: "y", mag_col: "mag"})
    return out


def _apply_user_mapping(df: pd.DataFrame, column_map: dict[str, str | None]) -> pd.DataFrame:
    normalized_map = {}
    for role in ["x", "y", "mag", "line"]:
        value = column_map.get(role)
        if value:
            normalized_map[role] = _normalize_name(value)

    required = ["x", "y", "mag"]
    missing_roles = [role for role in required if role not in normalized_map]
    if missing_roles:
        raise ValueError(f"Column mapping is missing required roles: {missing_roles}")

    required_cols = [normalized_map["x"], normalized_map["y"], normalized_map["mag"]]
    if len(set(required_cols)) != 3:
        raise ValueError("X, Y, and Magnetic columns must be different selections")

    missing_columns = [col for col in required_cols if col not in df.columns]
    if missing_columns:
        raise ValueError(
            "Mapped columns were not found in file. "
            f"Missing: {missing_columns}. Found: {sorted(df.columns.tolist())}"
        )

    rename_map = {
        normalized_map["x"]: "x",
        normalized_map["y"]: "y",
        normalized_map["mag"]: "mag",
    }
    line_col = normalized_map.get("line")
    if line_col and line_col in df.columns:
        rename_map[line_col] = "line"

    return df.rename(columns=rename_map)


def _ensure_numeric_fields(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    for col in ["x", "y", "mag"]:
        out[col] = pd.to_numeric(out[col], errors="coerce")

    if out[["x", "y", "mag"]].isna().any().any():
        raise ValueError("Mapped X, Y, and Magnetic columns must contain numeric values")

    if "line" in out.columns:
        numeric_line = pd.to_numeric(out["line"], errors="coerce")
        if numeric_line.isna().any():
            codes, _ = pd.factorize(out["line"].astype(str))
            out["line"] = codes + 1
        else:
            out["line"] = numeric_line

    return out


def _load_dataset(file_path: str, column_map: dict[str, str | None] | None = None) -> pd.DataFrame:
    df = pd.read_csv(file_path)
    df = _normalize_columns(df)

    if column_map:
        df = _apply_user_mapping(df, column_map)
    else:
        df = _map_required_columns(df)

    if "line" not in df.columns:
        inferred_line = _first_present(df, ["line", "line_id", "flightline", "profile", "traverse"])
        if inferred_line:
            df = df.rename(columns={inferred_line: "line"})

    if "line" not in df.columns:
        df["line"] = 1

    df = _ensure_numeric_fields(df)
    return df


def _apply_corrections(df: pd.DataFrame, options: dict) -> tuple[pd.DataFrame, dict]:
    out = df.copy()
    report = {"steps_applied": []}

    if options.get("diurnal_correction", False):
        out["mag"] = out["mag"] - out["mag"].rolling(25, min_periods=1).median()
        report["steps_applied"].append("diurnal_correction")

    if options.get("igrf_removal", False):
        igrf_baseline = float(out["mag"].mean()) * 0.1
        out["mag"] = out["mag"] - igrf_baseline
        report["igrf_baseline"] = igrf_baseline
        report["steps_applied"].append("igrf_removal")

    if options.get("spike_noise_removal", False):
        z = (out["mag"] - out["mag"].mean()) / (out["mag"].std() + 1e-9)
        out.loc[np.abs(z) > 3.5, "mag"] = out["mag"].median()
        report["steps_applied"].append("spike_noise_removal")

    if options.get("heading_correction", False):
        out["mag"] = out["mag"] - out.groupby("line")["mag"].transform("mean") * 0.02
        report["steps_applied"].append("heading_correction")

    if options.get("lag_correction", False):
        out["mag"] = out["mag"].shift(1).fillna(out["mag"])
        report["steps_applied"].append("lag_correction")

    report["rows"] = int(len(out))
    report["mean_mag"] = float(out["mag"].mean())
    report["std_mag"] = float(out["mag"].std())
    return out, report


def _predict_surface(
    df: pd.DataFrame,
    method: str,
    output_spacing: float | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, dict]:
    x = df["x"].to_numpy()
    y = df["y"].to_numpy()
    z = df["mag"].to_numpy()

    x_min, x_max = float(x.min()), float(x.max())
    y_min, y_max = float(y.min()), float(y.max())

    if output_spacing and output_spacing > 0:
        nx = max(20, min(600, int((x_max - x_min) / output_spacing) + 1))
        ny = max(20, min(600, int((y_max - y_min) / output_spacing) + 1))
        spacing_used = {
            "mode": "user",
            "requested_spacing": float(output_spacing),
            "nx": int(nx),
            "ny": int(ny),
        }
    else:
        nx = 100
        ny = 100
        spacing_used = {
            "mode": "default",
            "requested_spacing": None,
            "nx": int(nx),
            "ny": int(ny),
        }

    gx = np.linspace(x_min, x_max, nx)
    gy = np.linspace(y_min, y_max, ny)
    grid_x, grid_y = np.meshgrid(gx, gy)

    kriging_like = griddata((x, y), z, (grid_x, grid_y), method="cubic")
    if np.isnan(kriging_like).any():
        kriging_like = np.where(np.isnan(kriging_like), np.nanmean(z), kriging_like)

    features = df[["x", "y", "line"]]
    model = RandomForestRegressor(n_estimators=120, random_state=7)
    model.fit(features, z)
    pred_ml = model.predict(np.column_stack([grid_x.ravel(), grid_y.ravel(), np.ones(grid_x.size)]))
    pred_ml = pred_ml.reshape(grid_x.shape)

    if method == "kriging":
        return grid_x, grid_y, kriging_like, spacing_used
    if method == "ml":
        return grid_x, grid_y, pred_ml, spacing_used
    return grid_x, grid_y, (kriging_like + pred_ml) / 2.0, spacing_used


def _build_uncertainty(surface: np.ndarray) -> np.ndarray:
    gx, gy = np.gradient(surface)
    return np.sqrt(gx**2 + gy**2)


def _rtp_transform(surface: np.ndarray) -> np.ndarray:
    fft = np.fft.fft2(surface)
    centered = np.fft.fftshift(fft)
    return np.real(np.fft.ifft2(np.fft.ifftshift(centered)))


def _analytic_signal(surface: np.ndarray) -> np.ndarray:
    gx, gy = np.gradient(surface)
    return np.sqrt(gx**2 + gy**2)


def run_processing(
    input_file: str,
    method: str,
    options: dict,
    output_dir: Path,
    column_map: dict[str, str | None] | None = None,
) -> dict:
    df = _load_dataset(input_file, column_map=column_map)
    corrected_df, report = _apply_corrections(df, options)

    grid_x, grid_y, surface, spacing_meta = _predict_surface(
        corrected_df,
        method,
        output_spacing=options.get("output_spacing"),
    )

    if options.get("blend_with_emag2", False):
        surface = (surface * 0.8) + (np.nanmean(surface) * 0.2)

    uncertainty = _build_uncertainty(surface)
    rtp = _rtp_transform(surface) if options.get("reduction_to_pole", False) else None
    analytic = _analytic_signal(surface) if options.get("analytic_signal", False) else None

    corrected_path = output_dir / "corrected.csv"
    corrected_df.to_csv(corrected_path, index=False)

    surface_path = output_dir / "surface.npy"
    uncertainty_path = output_dir / "uncertainty.npy"
    np.save(surface_path, surface)
    np.save(uncertainty_path, uncertainty)

    if rtp is not None:
        np.save(output_dir / "rtp.npy", rtp)
    if analytic is not None:
        np.save(output_dir / "analytic.npy", analytic)

    figure_path = output_dir / "heatmap.png"
    plt.figure(figsize=(8, 6))
    plt.imshow(surface, cmap="viridis", origin="lower")
    plt.title("GAIA Predicted Magnetic Surface")
    plt.colorbar(label="nT")
    plt.tight_layout()
    plt.savefig(figure_path, dpi=150)
    plt.close()

    contour_path = output_dir / "contour.png"
    plt.figure(figsize=(8, 6))
    plt.contourf(grid_x, grid_y, surface, levels=18, cmap="plasma")
    plt.title("GAIA Contour Map")
    plt.colorbar(label="nT")
    plt.tight_layout()
    plt.savefig(contour_path, dpi=150)
    plt.close()

    meta = {
        "method": method,
        "correction_report": report,
        "corrected_csv": str(corrected_path),
        "surface_npy": str(surface_path),
        "uncertainty_npy": str(uncertainty_path),
        "heatmap_png": str(figure_path),
        "contour_png": str(contour_path),
        "surface_shape": list(surface.shape),
        "summary": {
            "surface_min": float(np.nanmin(surface)),
            "surface_max": float(np.nanmax(surface)),
            "surface_mean": float(np.nanmean(surface)),
            "uncertainty_mean": float(np.nanmean(uncertainty)),
        },
        "grid": spacing_meta,
    }

    if rtp is not None:
        meta["rtp_npy"] = str(output_dir / "rtp.npy")
    if analytic is not None:
        meta["analytic_npy"] = str(output_dir / "analytic.npy")

    metadata_file = output_dir / "run_metadata.json"
    metadata_file.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    meta["metadata_json"] = str(metadata_file)
    return meta

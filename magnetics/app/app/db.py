import sqlite3
from contextlib import contextmanager
from datetime import datetime

from app.config import DB_PATH


def init_db() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL,
                description TEXT,
                survey_type TEXT,
                data_kind TEXT,
                raw_file TEXT,
                corrected_file TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL,
                method TEXT NOT NULL,
                options_json TEXT NOT NULL,
                status TEXT NOT NULL,
                output_json TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (project_id) REFERENCES projects (id)
            )
            """
        )
        conn.commit()

        # Lightweight migration for existing databases created before v4 fields.
        existing_cols = {
            row[1]
            for row in conn.execute("PRAGMA table_info(projects)").fetchall()
        }
        missing = []
        if "description" not in existing_cols:
            missing.append("description TEXT")
        if "survey_type" not in existing_cols:
            missing.append("survey_type TEXT")
        if "data_kind" not in existing_cols:
            missing.append("data_kind TEXT")

        for clause in missing:
            conn.execute(f"ALTER TABLE projects ADD COLUMN {clause}")
        conn.commit()


@contextmanager
def get_conn():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def utc_now_iso() -> str:
    return datetime.utcnow().isoformat() + "Z"

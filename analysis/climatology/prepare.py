"""Create compact, deterministic application datasets from pinned source Parquet."""

from __future__ import annotations

import csv
import gzip
import json
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
RAW_ROOT = ROOT / "data/raw/huggingface"
OUT = ROOT / "data/processed"
FIELDS = [
    "site_id",
    "date_local",
    "model",
    "snapshot_id",
    "wave_height_max",
    "wave_period_max",
    "wave_direction_dominant",
]


def clean(value: object) -> object:
    if pd.isna(value):
        return None
    if hasattr(value, "item"):
        value = value.item()
    return value


def main() -> None:
    current = json.loads((RAW_ROOT / "current.json").read_text(encoding="utf-8"))
    raw = RAW_ROOT / current["revision"]
    parquet = sorted((raw / "data").rglob("*.parquet"))
    if not parquet:
        raise SystemExit(
            "No source Parquet files found. Run `make ingest-daily` first."
        )
    frame = pd.concat((pd.read_parquet(path) for path in parquet), ignore_index=True)
    missing = sorted(set(FIELDS) - set(frame.columns))
    if missing:
        raise SystemExit(
            f"Source schema is missing required fields: {', '.join(missing)}"
        )

    # Deduplicate only exact repeats. Distinct forecast snapshot_ids are retained.
    source_fields = list(frame.columns)
    frame = frame.drop_duplicates(keep="first")
    frame["date_local"] = pd.to_datetime(
        frame["date_local"], errors="raise"
    ).dt.strftime("%Y-%m-%d")
    OUT.mkdir(parents=True, exist_ok=True)
    for model in sorted(frame["model"].dropna().unique()):
        rows = frame.loc[frame.model == model, source_fields].sort_values(
            ["site_id", "date_local", "snapshot_id"], kind="stable"
        )
        payload = [
            {field: clean(value) for field, value in row.items()}
            for row in rows.to_dict("records")
        ]
        target = OUT / f"{model}.json.gz"
        with (
            target.open("wb") as file,
            gzip.GzipFile(fileobj=file, mode="wb", mtime=0) as zipped,
        ):
            zipped.write(
                json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode()
            )

    with (ROOT / "data/metadata/sites.csv").open(newline="", encoding="utf-8") as file:
        sites = list(csv.DictReader(file))
    (OUT / "sites.json").write_text(
        json.dumps(sites, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    source = json.loads((raw / "snapshot-manifest.json").read_text(encoding="utf-8"))
    summary = {
        "dataset": source["dataset"],
        "revision": source["revision"],
        "license": "CC-BY-4.0",
        "rows_after_exact_deduplication": len(frame),
        "models": {
            model: {
                "rows": int((frame.model == model).sum()),
                "first_date": str(frame.loc[frame.model == model, "date_local"].min()),
                "last_date": str(frame.loc[frame.model == model, "date_local"].max()),
                "snapshots": int(
                    frame.loc[frame.model == model, "snapshot_id"].nunique()
                ),
            }
            for model in sorted(frame["model"].dropna().unique())
        },
        "site_count": int(frame.site_id.nunique()),
        "fields": source_fields,
    }
    (OUT / "source-summary.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()

"""Fetch the public Sri Lankan Fisheries Weather Daily dataset at a fixed revision."""

from __future__ import annotations

import hashlib
import json
import os
import pathlib
import urllib.request

DATASET = "tharinduperera/sl-fisheries-weather-daily"
API = f"https://huggingface.co/api/datasets/{DATASET}"
ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW_ROOT = ROOT / "data/raw/huggingface"


def fetch(url: str, target: pathlib.Path) -> bytes:
    request = urllib.request.Request(
        url, headers={"User-Agent": "HarbourScope/0.1 research ingestion"}
    )
    with urllib.request.urlopen(request, timeout=90) as response:
        content = response.read()
    target.write_bytes(content)
    return content


def main() -> None:
    RAW_ROOT.mkdir(parents=True, exist_ok=True)
    metadata = json.loads(urllib.request.urlopen(API, timeout=30).read())
    revision = os.environ.get("HF_DATASET_REVISION", metadata["sha"])
    if len(revision) != 40:
        raise SystemExit("HF_DATASET_REVISION must be a 40-character commit SHA.")
    revision_metadata = json.loads(
        urllib.request.urlopen(f"{API}/revision/{revision}", timeout=30).read()
    )
    raw = RAW_ROOT / revision
    raw.mkdir(parents=True, exist_ok=True)

    entries = []
    for item in revision_metadata.get("siblings", []):
        name = item["rfilename"]
        if not name.startswith(("data/", "metadata/")) and name != "README.md":
            continue
        target = raw / name
        target.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://huggingface.co/datasets/{DATASET}/resolve/{revision}/{name}"
        if target.exists():
            data = target.read_bytes()
            expected_size = item.get("size")
            if expected_size is not None and len(data) != expected_size:
                raise SystemExit(
                    f"Pinned raw file changed on disk; preserving the existing snapshot: {target}"
                )
        else:
            data = fetch(url, target)
        entries.append(
            {
                "path": name,
                "size": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
                "url": url,
            }
        )
        print(f"Fetched {name} ({len(data):,} bytes)", flush=True)

    manifest = {
        "dataset": DATASET,
        "revision": revision,
        "license": "CC-BY-4.0",
        "parquet_files": entries,
    }
    (raw / "snapshot-manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    (RAW_ROOT / "current.json").write_text(
        json.dumps({"revision": revision}, indent=2) + "\n", encoding="utf-8"
    )
    site_source = raw / "metadata/sites.csv"
    if not site_source.exists():
        raise SystemExit("Pinned snapshot does not include metadata/sites.csv.")
    (ROOT / "data/metadata/sites.csv").write_bytes(site_source.read_bytes())
    print(f"Pinned source revision: {revision}")


if __name__ == "__main__":
    main()

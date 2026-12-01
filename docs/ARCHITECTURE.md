# Architecture

## Implemented path

```mermaid
flowchart TD
  A[Hugging Face revision API] --> B[scripts/ingest_daily.py]
  B --> C["data/raw/huggingface/{revision}"]
  C --> R[crates/pipeline-cli: SHA-256 and Parquet schema verification]
  C --> D[analysis/climatology/prepare.py]
  D --> E[data/processed/*.json.gz]
  E --> F[Go standard-library API]
  G[data/metadata/sites.csv] --> H[Site registry JSON]
  H --> F
  F --> P[Next.js same-origin proxy]
  P --> I[Next.js research workspace]
  I --> J[OpenStreetMap raster tiles]
  E -. future persistence path .-> DB[(TimescaleDB and PostGIS)]
  T[crates/threshold-engine] -. hand-checked reference tests .-> PY[Python reference analysis]
```

Raw files are grouped by immutable Hugging Face commit. The Rust verifier checks the file manifest and Parquet partition schemas without modifying raw snapshots. The Python preparation step preserves every source column and model/snapshot identity, removes exact duplicate rows only, and writes reproducible compressed JSON. A Rust threshold library implements a discrete interval research engine; a shared fixture is cross-checked in Rust and Python. The Go service calculates dashboard views; Next.js provides a same-origin proxy.

## Boundaries

The Go service loads processed JSON at startup and provides health, site registry, analysis and CSV endpoints. TimescaleDB/PostGIS migrations and a local Docker Compose service are present, but the API does not yet use that database. A vinext/Wrangler Cloudflare Worker path builds and proxies the same-origin API routes; it is not deployed, and no hosted Go API origin or R2 bucket is configured. The dataset is small enough for the current bundled local workflow; a larger deployment should move analysis to the persistent store before increasing source coverage.

The basemap uses OpenStreetMap raster tiles with attribution. The points come from the dataset’s `metadata/sites.csv`, at the listed sea reference coordinate. This does not provide harbour geometry or source model grid-cell boundaries.

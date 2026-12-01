# HarbourScope

HarbourScope is a historical coastal-environment research workspace for Sri Lankan fishing-harbour sampling locations. It evaluates available daily marine and weather records against a user-selected single-variable threshold and makes the source model, forecast snapshot, date coverage, and calculation denominator visible.

**Historical research only. Environmental threshold compliance does not establish navigational safety or actual harbour accessibility.** Vessel handling, harbour-basin conditions, bathymetry, tide, currents, infrastructure, and operating restrictions are outside the current analysis.

![HarbourScope Overview](docs/screenshots/overview.png)
_Overview workspace showing Galle Fishery Harbour (`era5_ocean`, `wave_height_max <= 2.0 m`, 2010–2026) with the 16-location offshore sampling map, valid-day compliance denominator, coverage bounds, daily climate trend, and monsoon breakdown._

## What it solves

Coastal and marine threshold analyses often hide their denominator, pool incompatible forecast runs, or treat reanalysis grids as harbour-basin measurements. HarbourScope keeps those boundaries explicit:

- **Visible denominators and coverage bounds**: Every compliance percentage reports valid observations, expected calendar dates, unknown days, and conservative/optimistic bounds across the full date range.
- **Separated source families**: Marine (`era5_ocean`, `ecmwf_wam`) and atmospheric (`era5`, `ecmwf_ifs025`) products are never merged, and archived forecast runs retain their individual `snapshot_id`.
- **Reproducible local pipeline**: Pinned Hugging Face Parquet ingestion (`SHA-256` manifest), deterministic Python/PyArrow preparation, a standard-library Go API, and a Next.js workspace with same-origin API proxying.

## Current implementation

The primary daily dataset is bundled at revision `04baf4a936fbae9934d047b77e1c715ed8a195c3` under `data/raw/huggingface/` (`211,360` deduplicated rows across `16` coastal locations). The application currently supports:

- Daily ERA5 marine wave and weather analyses across the 16 locations in the dataset registry.
- Configurable daily scalar thresholds for wave height/period, wind speed, precipitation, temperature, humidity, and sea-level pressure, with equality counted as meeting the selected threshold.
- Valid-day compliance, expected-date coverage, unknown-day counts, and lower/upper coverage bounds.
- Monthly and seasonal summaries (Northeast, First inter-monsoon, Southwest, Second inter-monsoon), consecutive qualifying-day runs, and ranked exceedance episodes.
- Location comparisons, field-specific threshold sensitivity curves, and CSV export (`GET /api/analysis?export=csv`).
- Separate ECMWF WAM and IFS archived forecast runs, each selectable by `snapshot_id`.
- Matched-date ECMWF WAM/ERA5 marine and ECMWF IFS/ERA5 weather comparisons for an explicit forecast snapshot.
- A pan-and-zoom OpenStreetMap view with source offshore reference points.
- A Rust duration-aware threshold engine (`crates/threshold-engine`) with multi-variable missing-data semantics, circular direction sectors, and contiguous window detection, cross-checked against a shared hand-calculated fixture in Python and Rust.
- A Rust Parquet snapshot verifier (`crates/pipeline-cli`) for manifest hashes, safe paths, partition schemas, and source-column coverage.
- PostgreSQL/TimescaleDB/PostGIS migrations and an optional local Docker Compose database.

The Go standard-library service powers the current bundled analysis and CSV exports. Next.js provides the browser workspace and same-origin API proxy. The Rust engine is not yet wired into the dashboard service, and the database schema is not yet the serving store.

This is a verified daily analytical slice. Hourly ERA5 retrieval, Copernicus Marine, GEBCO bathymetry, survey imports, connecting the Rust engine to the Go API, and using the database as the serving store remain outstanding. A Cloudflare Worker build and local runtime path are configured but not deployed; hosting requires a reachable Go API origin and an authenticated Cloudflare account.

## Workspace views

| View                    | Purpose                                                                                                                                                                                                              |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Model comparison**    | Matched same-site, same-date comparison between ERA5 reanalysis and an explicit ECMWF forecast snapshot (`ecmwf_wam` or `ecmwf_ifs025`), reporting mean difference, MAD, RMSE, correlation, and threshold agreement. |
| **Weather events**      | Continuous daily exceedance episodes beyond the selected threshold, ranked by duration with peak daily values.                                                                                                       |
| **Scenario laboratory** | Interactive threshold sensitivity curve across the variable's valid range alongside live 16-harbour compliance rankings.                                                                                             |
| **Data observatory**    | Immutable dataset revision metadata, per-model record counts and date spans, the discovered 17-column Parquet schema, and location coordinate provenance.                                                            |

### Model comparison

![Model comparison view](docs/screenshots/model-comparison.png)

### Exceedance episodes & threshold sensitivity

| Weather events                                              | Scenario laboratory                                                   |
| ----------------------------------------------------------- | --------------------------------------------------------------------- |
| ![Weather events view](docs/screenshots/weather-events.png) | ![Scenario laboratory view](docs/screenshots/scenario-laboratory.png) |

### Source registry & provenance

![Data observatory view](docs/screenshots/data-observatory.png)

## Quick start

Requirements: Node.js 22, pnpm 12.x, Python 3.12 or newer, `uv`, Go, and Rust stable. Docker is optional for the local TimescaleDB/PostGIS service.

```bash
make setup
make process
make dev
```

The preview starts at `http://localhost:3000` (and automatically selects the next available port if `3000` is occupied) while running the Go API on `http://127.0.0.1:8080`.

To start the optional local TimescaleDB/PostGIS database, copy `.env.example` to `.env`, set `HARBOURSCOPE_DB_PASSWORD`, run `make db-up`, then apply its schema with `make migrate`. Validate the immutable source snapshot with:

```bash
cargo run -p pipeline-cli -- verify
```

For the optional Cloudflare Worker path, run `make api` and `make worker-dev` in separate terminals. `make worker-preview` builds the Worker and serves it locally through Wrangler. See [Implementation status](docs/IMPLEMENTATION_STATUS.md) and [Deployment](docs/DEPLOYMENT.md) for compatibility and hosting requirements.

## Useful commands

```bash
make ingest-daily  # acquire a newer public dataset revision and rebuild processed files
make test          # Python, Rust, TypeScript and Go tests/typecheck
make lint          # ESLint, Ruff, Go vet and Rust Clippy
make db-up         # start the optional TimescaleDB/PostGIS service
make migrate       # apply the local database schema
make build         # optimized Next.js and Rust workspace build
make validate      # tests, lint and production build
```

`make ingest-era5`, `make ingest-copernicus`, and `make ingest-bathymetry` currently exit with a clear unavailable message. Their credential requirements and status are documented in [Data sources](docs/DATA_SOURCES.md).

## Architecture

```mermaid
flowchart LR
  HF[Hugging Face dataset, pinned commit] --> ING[Python acquisition and SHA-256 manifest]
  ING --> RAW[Immutable source Parquet]
  RAW --> PREP[Pandas and PyArrow deterministic preparation]
  PREP --> GZ[Per-model compressed JSON]
  GZ --> API[Go API on localhost:8080]
  API --> PROXY[Next.js same-origin API proxy]
  PROXY --> UI[Responsive research workspace]
  UI --> OSM[OpenStreetMap raster tiles]
```

See [Architecture](docs/ARCHITECTURE.md), [API](docs/API.md), [Scientific methodology](docs/SCIENTIFIC_METHODOLOGY.md), [Data pipeline](docs/DATA_PIPELINE.md), [Limitations](docs/LIMITATIONS.md), and [Attribution](docs/ATTRIBUTION.md) for technical details.

## Data and methods

The source bundle is CC BY 4.0. Source Parquet, original metadata, commit SHA, source URLs, and SHA-256 digests are retained in the revision directory. The UI's date fields represent the source's `date_local` daily aggregation; no hourly observations are inferred. Forecast runs keep their individual snapshot identity and are not pooled.

## Attribution

The bundled Sri Lankan Fisheries Weather Daily data is licensed under CC BY 4.0 and retains its source attribution; OpenStreetMap attribution is shown in the map and documented in [Attribution](docs/ATTRIBUTION.md). These data terms are separate from the software license.

## License & Custom Work

[![Hire me](https://img.shields.io/badge/Open%20to%20work-work%40withrana.com-brightgreen)](mailto:work@withrana.com) [![LinkedIn](https://img.shields.io/badge/LinkedIn-workwithrana-0A66C2?style=flat&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/workwithrana)
[![Upwork](https://img.shields.io/badge/Upwork-Hire%20Me-14A800?style=flat&logo=upwork&logoColor=white)](https://www.upwork.com/freelancers/~01bbcf6edb91a8df5f)
[![Contra](https://img.shields.io/badge/Contra-Hire%20Me-000000?style=flat)](https://contra.com/ranajahanzaib/)

**License:** MIT, see [LICENSE](LICENSE). Free for personal, academic, and commercial use.

**Author:** Rana Jahanzaib

**Need this built for your stack?** Email me what you're working on: work@withrana.com

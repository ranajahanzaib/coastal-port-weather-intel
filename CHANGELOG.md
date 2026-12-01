# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- A daily coastal research workspace for 16 Sri Lankan fishing-harbour sampling locations, using the pinned public marine and weather dataset.
- Field-specific daily threshold analysis, coverage bounds, seasonal summaries, exceedance episodes, CSV export, and source-aware model comparison.
- A Rust threshold engine and immutable Parquet snapshot verifier with shared Python/Rust reference coverage.
- Local PostgreSQL/TimescaleDB/PostGIS setup, documented Cloudflare Worker build path, and project-specific contribution and security guidance.

### Known limitations

- Hourly source acquisition, surveyed harbour geometry and bathymetry, database-backed API queries, multi-variable dashboard profiles, and hosted deployment are not available yet.

# Limitations

- The primary workspace analyzes one daily scalar at a time. Supported marine fields are maximum wave height and period; supported weather fields include wind, precipitation, temperature, humidity and pressure.
- Daily maximum classification says nothing about all hours of a day.
- No genuine hourly ERA5 extraction or analysis is available.
- Archived forecast snapshots are separate from reanalysis and must remain separate.
- ECMWF WAM/ERA5 differences do not establish model accuracy or independence.
- Dataset site coordinates and verification statements are inherited from source metadata, not surveyed here.
- OSM basemap is not survey-grade harbour geometry.
- No GEBCO bathymetry or licensed local bathymetric survey is bundled.
- No harbour entrance geometry, orientation, tide, current or in-basin conditions are modeled.
- No block bootstrap, source-grid uncertainty or validated vessel operating profile is implemented.
- The Rust threshold engine implements duration-aware multi-variable classification and windows, but the dashboard still uses a separate Go analysis path for one selected daily scalar. These daily scalar analyses do not implement combined vessel profiles or continuous hourly windows.
- The Rust pipeline command verifies the pinned source manifest, checksums and Parquet schemas; it does not acquire new revisions or publish normalized Parquet.
- PostgreSQL/TimescaleDB/PostGIS migrations and a local Compose database are available, but the Go API has not been connected to the database and the application does not currently depend on it.
- A vinext/Wrangler Cloudflare Worker build and local runtime are configured, but the Worker is not deployed. No hosted Go API origin or Cloudflare account is configured, and R2 asset storage is not set up.
- ERA5 hourly, Copernicus Marine, GEBCO and local survey acquisition remain unavailable; optional credentialed adapters still need implementation and credentials.
- Daily compliance is a historical environmental indicator, never a navigation or departure recommendation.

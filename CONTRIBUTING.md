# Contributing to HarbourScope

Contributions that improve scientific integrity, data provenance, accessibility, reliability, or the research experience are welcome.

## Development setup

Use Node.js 22, pnpm 12.25.1, Python 3.12 or newer, uv, and Rust stable. Docker is optional unless you are working with the local TimescaleDB/PostGIS service.

```bash
make setup
make process
make dev
```

Run the available validation suite before opening a pull request:

```bash
make validate
```

The daily dataset is public and does not require a token. `make ingest-daily` downloads a source revision and keeps it in a revision-specific directory. Do not overwrite archived raw snapshots. ERA5, Copernicus Marine, and bathymetry acquisition commands are not available yet; do not add generated or synthetic environmental data as substitutes.

## Contribution guidelines

- Keep source model, snapshot, location, units, date coverage, and data lineage explicit.
- Preserve the distinction between daily aggregates and hourly or sub-daily observations.
- Treat missing or unsupported values as unavailable; do not infer observations.
- Describe threshold results as historical environmental indicators, not evidence of navigational safety or actual harbour accessibility.
- Add or update tests for changes to analysis, parsing, API behavior, or data processing.
- Update the relevant user or developer documentation when a command, configuration, or limitation changes.
- Never commit populated `.env` or `.dev.vars` files, credentials, private keys, local logs, or unreviewed data exports. The tracked example environment files contain variable names and local defaults only.

## Pull requests

Use the pull request template to summarize the change, link a related issue when one exists, and list the checks that were run. Include source and license details when adding data or external assets. Explain any known limitations that affect interpretation or reproduction.

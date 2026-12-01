# Data pipeline

## Acquire

`make ingest-daily` calls the Hugging Face dataset API, resolves a 40-character commit SHA, reads the files present at that revision, and downloads the original `data/` and required metadata files. Files are stored under `data/raw/huggingface/{revision}/`. Existing files are not replaced. Each downloaded file receives a SHA-256 digest and source URL in `snapshot-manifest.json`; `current.json` points processing at the most recently acquired revision.

To select a known revision, set `HF_DATASET_REVISION` in the environment to its commit SHA. The dataset is public and does not require a paid account or token.

## Process

`make process` reads all Parquet files in the active revision with PyArrow and Pandas, verifies required columns, removes exact duplicate rows, sorts by site/date/snapshot, preserves the full discovered schema and writes one deterministic gzip JSON file per model. Gzip timestamps are fixed for reproducibility. `source-summary.json` records model row counts, date spans, snapshot counts, fields, revision and license.

The source stores local daily aggregates. This process does not resample hourly data, estimate unobserved values, combine forecasts, or infer harbour-basin conditions.

## Rust snapshot verification

`cargo run -p pipeline-cli -- verify` validates the pinned raw snapshot before processing: each manifest path is constrained to the revision directory, every listed file's byte count and SHA-256 must match, each Parquet footer is inspected, partition-specific required fields are checked, schema stability is checked within each source partition, and the union of discovered columns is checked against the published dataset fields. The command does not download or rewrite source files. If the default Cargo registry cache is not writable, set `CARGO_HOME` to a writable directory.

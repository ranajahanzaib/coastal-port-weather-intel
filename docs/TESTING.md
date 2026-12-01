# Testing

`make test` runs three Python reference tests, TypeScript typecheck, and Go API tests for threshold boundary/missing values, pinned-dataset daily denominators and explicit forecast snapshot filtering. `make lint` runs ESLint, Ruff and `go vet`. `make build` creates an optimized Next.js build.

`make test` runs Python reference tests (including a hand-calculated fixture shared with the Rust engine), Rust unit/integration tests, TypeScript typechecking and Go API tests. `make lint` also runs Rust Clippy with warnings denied. The Rust snapshot verifier was run against the pinned Parquet files and their 44-entry manifest. The Compose database is initialized by the migration scripts; the Go API is not connected to it yet.

The current checks do not cover every end-to-end workflow. There is no Playwright journey suite, automated browser viewport matrix, or production dataset migration test that loads all observations into TimescaleDB. A manual desktop browser review has been performed; local checks do not imply hosted CI results.

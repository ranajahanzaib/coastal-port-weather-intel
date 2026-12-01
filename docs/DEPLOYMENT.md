# Deployment

The verified application target is a local Go API plus a production-mode Next.js preview. `make dev` rebuilds processed data and the web bundle, starts the Go service on an available localhost port, then serves the preview on port 3000 or the next available port. `pnpm dev` starts the webpack development server with the same Go API.

`docker compose up -d database` starts the local TimescaleDB/PostGIS service using the official TimescaleDB-HA image. The SQL schema is initialized from `infrastructure/postgres/migrations/` when its data volume is first created. `make migrate` reruns the idempotent core migration against the running database. The current Go API still serves the bundled processed files and does not yet read or write this database.

## Cloudflare Worker path

The Next.js application has an optional Cloudflare Worker build through vinext and Wrangler. The compatibility scan reports 85% support with no outright issue; Turbopack, webpack, and Next cache-components settings are partial. The existing Node/Next local preview remains the default.

To run the Worker locally, start the API with `make api` in one terminal, then run `make worker-dev` in another. The first run copies `apps/web/.dev.vars.example` to the ignored local `apps/web/.dev.vars`. To build and serve the generated Worker with Wrangler, run `make worker-preview`.

For a hosted deployment, configure the Worker secret `HARBOURSCOPE_API_URL` with a reachable HTTPS Go API origin, authenticate Wrangler to the intended Cloudflare account, and create/configure an R2 bucket before enabling analytical asset caching. Then review the target account and run `make worker-deploy`. No account, origin, R2 bucket, or deployment is configured by this repository, and none is claimed as live. The local API binds only to loopback and cannot serve as a hosted origin.

The Worker config enables `nodejs_compat`, observability, and immutable caching for fingerprinted Next static assets. It does not cache analytical API responses. The `HARBOURSCOPE_API_URL` secret is required so the Worker fails visibly when its backend origin is absent. Keep credentials out of tracked files.

Credential-dependent source integrations are optional and not configured in this local build. The Compose database requires `HARBOURSCOPE_DB_PASSWORD`; set it in an untracked `.env` file before starting the database, and use a distinct secret for every shared environment.

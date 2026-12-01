.PHONY: setup dev api worker-dev worker-build worker-preview worker-deploy ingest ingest-daily ingest-era5 ingest-copernicus ingest-bathymetry process analyze migrate db-up db-down db-logs test rust-test lint format build validate

setup:
	uv sync
	pnpm install
	cargo fetch

dev: process build
	HARBOURSCOPE_PREVIEW=1 pnpm dev

api:
	cd services/api && go run .

worker-dev:
	@test -f apps/web/.dev.vars || cp apps/web/.dev.vars.example apps/web/.dev.vars
	cd apps/web && WRANGLER_LOG_PATH=.wrangler/wrangler.log WRANGLER_REGISTRY_PATH=.wrangler/registry pnpm dev:vinext

worker-build:
	cd apps/web && pnpm build:vinext

worker-preview: worker-build
	@test -f apps/web/.dev.vars || cp apps/web/.dev.vars.example apps/web/.dev.vars
	cd apps/web && WRANGLER_LOG_PATH=.wrangler/wrangler.log WRANGLER_REGISTRY_PATH=.wrangler/registry pnpm start:vinext

worker-deploy:
	cd apps/web && pnpm deploy:vinext

ingest: ingest-daily

ingest-daily:
	uv run python scripts/ingest_daily.py
	uv run python analysis/climatology/prepare.py

ingest-era5:
	@echo "Hourly ERA5 acquisition is not implemented yet. See docs/DATA_SOURCES.md for current availability."
	@exit 2

ingest-copernicus:
	@echo "Copernicus Marine acquisition is not implemented yet. See docs/DATA_SOURCES.md for current availability."
	@exit 2

ingest-bathymetry:
	@echo "Bathymetry import is not implemented yet. No bathymetric observations are bundled."
	@exit 2

process:
	uv run python analysis/climatology/prepare.py

analyze: process

migrate:
	docker compose exec -T database psql -U harbourscope -d harbourscope -v ON_ERROR_STOP=1 -f /docker-entrypoint-initdb.d/001_core.sql

db-up:
	docker compose up -d database

db-down:
	docker compose stop database

db-logs:
	docker compose logs -f database

test:
	uv run python -m unittest discover -s analysis/climatology -p 'test_*.py'
	$(MAKE) rust-test
	cd apps/web && pnpm exec tsc --noEmit
	cd services/api && go test ./...

rust-test:
	cargo test --workspace --lib --bins --tests

lint:
	pnpm lint
	uv run ruff check analysis scripts
	cd services/api && go vet ./...
	cargo clippy --workspace --all-targets -- -D warnings

format:
	uv run ruff format analysis scripts
	gofmt -w services/api/*.go
	cargo fmt --all -- --check

build:
	pnpm build
	cargo build --workspace

validate: test lint build

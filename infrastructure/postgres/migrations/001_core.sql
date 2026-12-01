BEGIN;

CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS data_sources (
    source_id text PRIMARY KEY,
    name text NOT NULL,
    homepage_url text NOT NULL,
    license_id text,
    attribution text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS source_revisions (
    revision_id text PRIMARY KEY,
    source_id text NOT NULL REFERENCES data_sources(source_id),
    revision text NOT NULL,
    published_at timestamptz,
    retrieved_at timestamptz NOT NULL,
    manifest_sha256 char(64) NOT NULL,
    manifest jsonb NOT NULL,
    UNIQUE (source_id, revision)
);

CREATE TABLE IF NOT EXISTS ingestion_runs (
    run_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    revision_id text NOT NULL REFERENCES source_revisions(revision_id),
    status text NOT NULL CHECK (status IN ('running', 'succeeded', 'failed', 'partial')),
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    records_read bigint NOT NULL DEFAULT 0 CHECK (records_read >= 0),
    records_published bigint NOT NULL DEFAULT 0 CHECK (records_published >= 0),
    errors jsonb NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS dataset_manifests (
    manifest_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    revision_id text NOT NULL REFERENCES source_revisions(revision_id),
    artifact_uri text NOT NULL,
    artifact_format text NOT NULL,
    sha256 char(64) NOT NULL,
    metadata jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (revision_id, artifact_uri)
);

CREATE TABLE IF NOT EXISTS harbours (
    harbour_id text PRIMARY KEY,
    official_name text NOT NULL,
    alternative_names text[] NOT NULL DEFAULT '{}',
    coastal_region text,
    location geometry(Point, 4326),
    coordinate_source_url text,
    verification_status text NOT NULL DEFAULT 'unverified',
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS harbours_location_gix ON harbours USING gist(location);

CREATE TABLE IF NOT EXISTS harbour_geometries (
    geometry_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    geometry_kind text NOT NULL,
    geom geometry(Geometry, 4326) NOT NULL,
    source_revision_id text REFERENCES source_revisions(revision_id),
    source_url text,
    verification_status text NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS harbour_geometries_geom_gix ON harbour_geometries USING gist(geom);
CREATE INDEX IF NOT EXISTS harbour_geometries_harbour_idx ON harbour_geometries(harbour_id, geometry_kind);

CREATE TABLE IF NOT EXISTS harbour_reference_points (
    reference_point_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    reference_kind text NOT NULL,
    location geometry(Point, 4326) NOT NULL,
    source_revision_id text REFERENCES source_revisions(revision_id),
    source_url text,
    verification_status text NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS harbour_reference_points_location_gix ON harbour_reference_points USING gist(location);

CREATE TABLE IF NOT EXISTS bathymetry_assets (
    asset_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    source_revision_id text REFERENCES source_revisions(revision_id),
    artifact_uri text NOT NULL,
    format text NOT NULL,
    crs text NOT NULL,
    vertical_datum text NOT NULL,
    resolution_m double precision,
    surveyed_at date,
    footprint geometry(Geometry, 4326),
    sha256 char(64) NOT NULL,
    metadata jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bathymetry_assets_footprint_gix ON bathymetry_assets USING gist(footprint);

CREATE TABLE IF NOT EXISTS weather_models (
    model_id text PRIMARY KEY,
    provider text NOT NULL,
    product_name text NOT NULL,
    temporal_resolution_seconds integer CHECK (temporal_resolution_seconds > 0),
    grid_resolution_m double precision CHECK (grid_resolution_m > 0),
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS environmental_samples (
    observed_at timestamptz NOT NULL,
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    model_id text NOT NULL REFERENCES weather_models(model_id),
    snapshot_id text NOT NULL,
    revision_id text NOT NULL REFERENCES source_revisions(revision_id),
    reference_point_id uuid REFERENCES harbour_reference_points(reference_point_id),
    temporal_resolution_seconds integer NOT NULL CHECK (temporal_resolution_seconds > 0),
    wave_height_m double precision CHECK (wave_height_m >= 0),
    wave_period_s double precision CHECK (wave_period_s >= 0),
    wave_direction_deg double precision CHECK (wave_direction_deg >= 0 AND wave_direction_deg < 360),
    wind_speed_m_s double precision CHECK (wind_speed_m_s >= 0),
    wind_gust_m_s double precision CHECK (wind_gust_m_s >= 0),
    wind_direction_deg double precision CHECK (wind_direction_deg >= 0 AND wind_direction_deg < 360),
    current_speed_m_s double precision CHECK (current_speed_m_s >= 0),
    water_level_m double precision,
    sea_surface_temperature_c double precision,
    pressure_hpa double precision CHECK (pressure_hpa > 0),
    raw_units jsonb NOT NULL DEFAULT '{}'::jsonb,
    quality_flags text[] NOT NULL DEFAULT '{}',
    PRIMARY KEY (observed_at, harbour_id, model_id, snapshot_id)
);
SELECT create_hypertable('environmental_samples', by_range('observed_at'), if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS environmental_samples_harbour_time_idx ON environmental_samples(harbour_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS environmental_samples_model_snapshot_time_idx ON environmental_samples(model_id, snapshot_id, observed_at DESC);

CREATE TABLE IF NOT EXISTS daily_environmental_aggregates (
    local_date date NOT NULL,
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    model_id text NOT NULL REFERENCES weather_models(model_id),
    snapshot_id text NOT NULL,
    revision_id text NOT NULL REFERENCES source_revisions(revision_id),
    wave_height_max_m double precision CHECK (wave_height_max_m >= 0),
    wave_period_max_s double precision CHECK (wave_period_max_s >= 0),
    wave_direction_dominant_deg double precision CHECK (wave_direction_dominant_deg >= 0 AND wave_direction_dominant_deg < 360),
    valid_duration_seconds integer CHECK (valid_duration_seconds >= 0),
    expected_duration_seconds integer CHECK (expected_duration_seconds >= valid_duration_seconds),
    PRIMARY KEY (local_date, harbour_id, model_id, snapshot_id)
);

CREATE TABLE IF NOT EXISTS threshold_profiles (
    profile_id uuid NOT NULL DEFAULT gen_random_uuid(),
    revision integer NOT NULL CHECK (revision > 0),
    profile_name text NOT NULL,
    illustrative boolean NOT NULL DEFAULT TRUE,
    definition jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, revision)
);

CREATE TABLE IF NOT EXISTS analysis_runs (
    analysis_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    revision_id text NOT NULL REFERENCES source_revisions(revision_id),
    profile_id uuid NOT NULL,
    profile_revision integer NOT NULL,
    analysis_version text NOT NULL,
    temporal_resolution_seconds integer NOT NULL CHECK (temporal_resolution_seconds > 0),
    period_start timestamptz NOT NULL,
    period_end timestamptz NOT NULL CHECK (period_end > period_start),
    parameters jsonb NOT NULL,
    status text NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (profile_id, profile_revision) REFERENCES threshold_profiles(profile_id, revision)
);

CREATE TABLE IF NOT EXISTS compliance_results (
    analysis_id uuid NOT NULL REFERENCES analysis_runs(analysis_id),
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    model_id text NOT NULL REFERENCES weather_models(model_id),
    snapshot_id text NOT NULL,
    expected_duration_seconds bigint NOT NULL CHECK (expected_duration_seconds >= 0),
    meets_duration_seconds bigint NOT NULL CHECK (meets_duration_seconds >= 0),
    exceeds_duration_seconds bigint NOT NULL CHECK (exceeds_duration_seconds >= 0),
    unknown_duration_seconds bigint NOT NULL CHECK (unknown_duration_seconds >= 0),
    metrics jsonb NOT NULL,
    PRIMARY KEY (analysis_id, harbour_id, model_id, snapshot_id)
);

CREATE TABLE IF NOT EXISTS environmental_windows (
    window_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_id uuid NOT NULL REFERENCES analysis_runs(analysis_id),
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    model_id text NOT NULL REFERENCES weather_models(model_id),
    snapshot_id text NOT NULL,
    status text NOT NULL CHECK (status IN ('meets', 'exceeds')),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    duration_seconds bigint NOT NULL CHECK (duration_seconds > 0),
    peak_wave_height_m double precision,
    max_wind_speed_m_s double precision,
    variables text[] NOT NULL DEFAULT '{}',
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS environmental_windows_harbour_start_idx ON environmental_windows(harbour_id, starts_at DESC);

CREATE TABLE IF NOT EXISTS exceedance_events (
    event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_id uuid NOT NULL REFERENCES analysis_runs(analysis_id),
    event_key text NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    affected_harbours text[] NOT NULL DEFAULT '{}',
    peak_intensity jsonb NOT NULL,
    cumulative_exceedance jsonb NOT NULL,
    seasonal_context text,
    model_agreement jsonb NOT NULL DEFAULT '{}'::jsonb,
    UNIQUE (analysis_id, event_key)
);

CREATE TABLE IF NOT EXISTS monthly_climatology (
    analysis_id uuid NOT NULL REFERENCES analysis_runs(analysis_id),
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    model_id text NOT NULL REFERENCES weather_models(model_id),
    month smallint NOT NULL CHECK (month BETWEEN 1 AND 12),
    metrics jsonb NOT NULL,
    PRIMARY KEY (analysis_id, harbour_id, model_id, month)
);

CREATE TABLE IF NOT EXISTS seasonal_climatology (
    analysis_id uuid NOT NULL REFERENCES analysis_runs(analysis_id),
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    model_id text NOT NULL REFERENCES weather_models(model_id),
    season text NOT NULL,
    season_year integer NOT NULL,
    metrics jsonb NOT NULL,
    PRIMARY KEY (analysis_id, harbour_id, model_id, season, season_year)
);

CREATE TABLE IF NOT EXISTS model_comparisons (
    comparison_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    analysis_id uuid NOT NULL REFERENCES analysis_runs(analysis_id),
    harbour_id text NOT NULL REFERENCES harbours(harbour_id),
    model_a text NOT NULL REFERENCES weather_models(model_id),
    snapshot_a text NOT NULL,
    model_b text NOT NULL REFERENCES weather_models(model_id),
    snapshot_b text NOT NULL,
    matched_sample_count bigint NOT NULL CHECK (matched_sample_count >= 0),
    metrics jsonb NOT NULL,
    UNIQUE (analysis_id, harbour_id, model_a, snapshot_a, model_b, snapshot_b)
);

CREATE TABLE IF NOT EXISTS quality_control_flags (
    flag_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    revision_id text NOT NULL REFERENCES source_revisions(revision_id),
    entity_kind text NOT NULL,
    entity_key text NOT NULL,
    severity text NOT NULL CHECK (severity IN ('info', 'warning', 'error')),
    flag_code text NOT NULL,
    details jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS research_workspaces (
    workspace_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_subject text NOT NULL,
    workspace_name text NOT NULL,
    visibility text NOT NULL CHECK (visibility IN ('private', 'shared')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saved_scenarios (
    scenario_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL REFERENCES research_workspaces(workspace_id) ON DELETE CASCADE,
    profile_id uuid,
    profile_revision integer,
    scenario_name text NOT NULL,
    parameters jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (profile_id, profile_revision) REFERENCES threshold_profiles(profile_id, revision)
);

INSERT INTO schema_migrations(version) VALUES ('001_core') ON CONFLICT DO NOTHING;
COMMIT;

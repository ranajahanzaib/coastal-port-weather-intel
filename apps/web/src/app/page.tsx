"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";

const HarbourMap = dynamic(() => import("@/components/HarbourMap"), {
  ssr: false,
});

type Site = {
  site_id: string;
  name: string;
  site_kind: string;
  coastal_sector: string;
  lat_sea: string;
  lon_sea: string;
  coordinate_source_url: string;
  verification_status: string;
};
type Report = {
  site: Site;
  model: string;
  field: string;
  fieldInfo: AnalysisField;
  analysisFields: AnalysisField[];
  threshold: number;
  start: string;
  end: string;
  snapshot: string | null;
  metrics: {
    expected_days: number;
    valid_days: number;
    meets_days: number;
    exceedance_days: number;
    unknown_days: number;
    coverage: number | null;
    compliance: number | null;
    conservative_compliance: number | null;
    optimistic_compliance: number | null;
    mean: number | null;
    median: number | null;
    p90: number | null;
    longest_compliant_run_days: number;
  };
  monthly: {
    month: string;
    mean: number | null;
    maximum: number | null;
    count: number;
    meets: number;
    exceeds: number;
  }[];
  annual: {
    year: number;
    mean: number | null;
    count: number;
    meets: number;
    exceeds: number;
  }[];
  seasonal: {
    season: string;
    count: number;
    meets: number;
    exceeds: number;
    compliance: number | null;
  }[];
  comparison: {
    site_id: string;
    name: string;
    region: string;
    kind: string;
    valid_days: number;
    compliance: number | null;
    mean: number | null;
  }[];
  sensitivity: { threshold: number; compliance: number | null }[];
  pairedComparison: {
    forecast_model: string;
    reference_model: string;
    snapshot: string | null;
    matched_days: number;
    first_date: string | null;
    last_date: string | null;
    mean_difference: number | null;
    mean_absolute_difference: number | null;
    root_mean_square_difference: number | null;
    correlation: number | null;
    threshold_agreement: number | null;
  };
  events: { start: string; end: string; days: number; peak: number }[];
  fields: string[];
  snapshots: string[];
  comparisonSnapshots: string[];
  source: {
    dataset: string;
    revision: string;
    license: string;
    rows_after_exact_deduplication: number;
    site_count: number;
    models: Record<
      string,
      { rows: number; first_date: string; last_date: string; snapshots: number }
    >;
    fields: string[];
    activeModel: {
      rows: number;
      first_date: string;
      last_date: string;
      snapshots: number;
    };
  };
};
type AnalysisField = {
  id: string;
  label: string;
  unit: string;
  aggregation: string;
  available_models: string[];
  minimum_threshold: number;
  maximum_threshold: number;
  threshold_step: number;
  default_threshold: number;
};
type Section =
  | "Overview"
  | "Accessibility"
  | "Seasonal observatory"
  | "Weather events"
  | "Scenario laboratory"
  | "Model comparison"
  | "Data observatory";

const nav: { label: Section; icon: string; note: string }[] = [
  { label: "Overview", icon: "◫", note: "Research workspace" },
  { label: "Accessibility", icon: "⌁", note: "Threshold explorer" },
  { label: "Seasonal observatory", icon: "◌", note: "Monsoon patterns" },
  { label: "Weather events", icon: "≋", note: "Historical episodes" },
  { label: "Scenario laboratory", icon: "⌗", note: "Threshold sensitivity" },
  { label: "Model comparison", icon: "⇄", note: "Source agreement" },
  { label: "Data observatory", icon: "▤", note: "Coverage & provenance" },
];
const modelNames: Record<string, string> = {
  era5_ocean: "ERA5 · marine reanalysis",
  ecmwf_wam: "ECMWF WAM · archived forecast",
  ecmwf_ifs025: "ECMWF IFS · archived forecast",
  era5: "ERA5 · weather reanalysis",
};
const pct = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(1)}%`;
const measurement = (value: number | null | undefined, unit: string) =>
  value == null ? "—" : `${value.toFixed(2)} ${unit}`;

function Icon({ name }: { name: string }) {
  return (
    <span className="nav-glyph" aria-hidden="true">
      {name}
    </span>
  );
}

function TrendChart({
  report,
  threshold,
}: {
  report: Report;
  threshold: number;
}) {
  const rows = report.monthly.filter((row) => row.mean !== null);
  const width = 900,
    height = 230,
    left = 44,
    right = 18,
    top = 20,
    bottom = 34;
  const max = Math.max(
    threshold * 1.7,
    ...rows.map((row) => row.maximum ?? 0),
    1,
  );
  const px = (index: number) =>
    left +
    (rows.length < 2
      ? 0
      : (index / (rows.length - 1)) * (width - left - right));
  const py = (value: number) =>
    top + ((max - value) / max) * (height - top - bottom);
  const path = rows
    .map(
      (row, i) =>
        `${i === 0 ? "M" : "L"}${px(i).toFixed(1)},${py(row.mean!).toFixed(1)}`,
    )
    .join(" ");
  const area = rows.length
    ? `${path} L${px(rows.length - 1)},${height - bottom} L${px(0)},${height - bottom} Z`
    : "";
  const thresholdY = py(threshold);
  const tickRows = rows.filter(
    (row, i) => i === 0 || row.month.endsWith("-01") || i === rows.length - 1,
  );
  return (
    <div className="trend-wrap">
      <div className="chart-legend">
        <span>
          <i className="legend-line sea" />
          Monthly mean
        </span>
        <span>
          <i className="legend-line dashed" />
          Threshold
        </span>
        <span className="legend-note">
          {report.fieldInfo.aggregation} · {report.fieldInfo.unit}
        </span>
      </div>
      <div className="chart-svg-holder">
        <svg
          className="trend-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${report.fieldInfo.label} over the selected historical period`}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((part) => {
            const y = top + part * (height - top - bottom);
            const value = max * (1 - part);
            return (
              <g key={part}>
                <line
                  className="chart-grid"
                  x1={left}
                  x2={width - right}
                  y1={y}
                  y2={y}
                />
                <text
                  className="axis-label"
                  x={left - 8}
                  y={y + 4}
                  textAnchor="end"
                >
                  {value.toFixed(1)}
                </text>
              </g>
            );
          })}
          <path className="chart-area" d={area} />
          <line
            className="threshold-line"
            x1={left}
            x2={width - right}
            y1={thresholdY}
            y2={thresholdY}
          />
          {rows.length > 1 && <path className="chart-line" d={path} />}
          {rows.length === 1 && (
            <circle
              className="chart-point"
              cx={px(0)}
              cy={py(rows[0].mean!)}
              r="5"
            />
          )}
          {tickRows.map((row) => {
            const index = rows.indexOf(row);
            return (
              <text
                key={row.month}
                className="axis-label date-label"
                x={px(index)}
                y={height - 10}
                textAnchor="middle"
              >
                {row.month.slice(0, 4)}
                {row.month.endsWith("-01") ? "" : `·${row.month.slice(5)}`}
              </text>
            );
          })}
        </svg>
      </div>
      <div className="chart-footnote">
        Line shows monthly means; threshold classification uses the source’s{" "}
        {report.fieldInfo.aggregation} values. Records remain at daily
        resolution.
      </div>
    </div>
  );
}

function SeasonChart({ report }: { report: Report }) {
  const order = [
    "Northeast monsoon",
    "First inter-monsoon",
    "Southwest monsoon",
    "Second inter-monsoon",
  ];
  const list = order.map(
    (name) =>
      report.seasonal.find((row) => row.season === name) ?? {
        season: name,
        count: 0,
        meets: 0,
        exceeds: 0,
        compliance: null,
      },
  );
  return (
    <div className="season-list">
      {list.map((item, index) => (
        <div className="season-row" key={item.season}>
          <div className="season-name">
            <span className={`season-mark mark-${index}`} />
            {item.season}
          </div>
          <div className="season-track">
            <span style={{ width: `${Math.max(0, item.compliance ?? 0)}%` }} />
          </div>
          <strong>{pct(item.compliance)}</strong>
          <small>{item.count.toLocaleString()} valid days</small>
        </div>
      ))}
    </div>
  );
}

function ComplianceBars({
  report,
  onSelect,
}: {
  report: Report;
  onSelect: (id: string) => void;
}) {
  const items = [...report.comparison].sort(
    (a, b) => (b.compliance ?? -1) - (a.compliance ?? -1),
  );
  return (
    <div className="rank-list">
      {items.slice(0, 10).map((site, index) => (
        <button
          className={`rank-row ${site.site_id === report.site.site_id ? "active" : ""}`}
          key={site.site_id}
          onClick={() => onSelect(site.site_id)}
        >
          <span className="rank-num">{String(index + 1).padStart(2, "0")}</span>
          <span className="rank-label">
            <b>{site.name.replace(/ (Fishery )?Harbour$/i, "")}</b>
            <small>
              {site.region} coast · {site.valid_days.toLocaleString()} days
            </small>
          </span>
          <span className="rank-track">
            <i style={{ width: `${Math.max(0, site.compliance ?? 0)}%` }} />
          </span>
          <strong>{pct(site.compliance)}</strong>
        </button>
      ))}
    </div>
  );
}

function SensitivityChart({ report }: { report: Report }) {
  const values = report.sensitivity;
  const field = report.fieldInfo;
  const width = 760,
    height = 220,
    left = 50,
    right = 24,
    top = 22,
    bottom = 36;
  const px = (value: number) =>
    left +
    ((value - field.minimum_threshold) /
      (field.maximum_threshold - field.minimum_threshold)) *
      (width - left - right);
  const py = (value: number) =>
    top + ((100 - value) / 100) * (height - top - bottom);
  const path = values
    .filter((item) => item.compliance !== null)
    .map(
      (item, index) =>
        `${index === 0 ? "M" : "L"}${px(item.threshold)},${py(item.compliance!)}`,
    )
    .join(" ");
  const ticks = Array.from(
    { length: 6 },
    (_, index) =>
      field.minimum_threshold +
      ((field.maximum_threshold - field.minimum_threshold) * index) / 5,
  );
  const precision = field.threshold_step < 1 ? 1 : 0;
  return (
    <div className="sensitivity-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Historical compliance response to the ${field.label.toLowerCase()} threshold`}
      >
        {[0, 25, 50, 75, 100].map((value) => (
          <g key={value}>
            <line
              x1={left}
              x2={width - right}
              y1={py(value)}
              y2={py(value)}
              className="chart-grid"
            />
            <text
              className="axis-label"
              x={left - 8}
              y={py(value) + 4}
              textAnchor="end"
            >
              {value}%
            </text>
          </g>
        ))}
        <path className="sensitivity-line" d={path} />
        {values.map((item) => (
          <circle
            key={item.threshold}
            cx={px(item.threshold)}
            cy={py(item.compliance ?? 0)}
            r={Math.abs(item.threshold - report.threshold) < 0.01 ? 5 : 2.5}
            className={
              Math.abs(item.threshold - report.threshold) < 0.01
                ? "sensitivity-current"
                : "sensitivity-dot"
            }
          />
        ))}
        {ticks.map((value) => (
          <text
            key={value}
            className="axis-label"
            x={px(value)}
            y={height - 10}
            textAnchor="middle"
          >
            {value.toFixed(precision)} {field.unit}
          </text>
        ))}
      </svg>
      <p>
        Based on the same {report.metrics.valid_days.toLocaleString()} valid
        observations. The selected threshold is highlighted. A higher compliance
        value does not imply a safer or preferred operating limit.
      </p>
    </div>
  );
}

function formatDate(date: string) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export default function Home() {
  const [section, setSection] = useState<Section>("Overview");
  const [sites, setSites] = useState<Site[]>([]);
  const [siteId, setSiteId] = useState("galle");
  const [model, setModel] = useState("era5_ocean");
  const [field, setField] = useState("wave_height_max");
  const [snapshot, setSnapshot] = useState("latest");
  const [comparisonSnapshot, setComparisonSnapshot] = useState("latest");
  const [threshold, setThreshold] = useState(2);
  const [start, setStart] = useState(2010);
  const [end, setEnd] = useState(2026);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  const refresh = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      const query = new URLSearchParams({
        site: siteId,
        model,
        field,
        threshold: String(threshold),
        start: String(start),
        end: String(end),
        snapshot,
        comparisonSnapshot,
      });
      try {
        const response = await fetch(`/api/analysis?${query}`, { signal });
        if (!response.ok)
          throw new Error(`Analysis request returned ${response.status}`);
        const result = (await response.json()) as Report;
        setReport(result);
        const next = new URL(window.location.href);
        for (const [key, value] of Object.entries({
          site: siteId,
          model,
          field,
          threshold: String(threshold),
          start: String(start),
          end: String(end),
          comparisonSnapshot,
        }))
          next.searchParams.set(key, value);
        window.history.replaceState({}, "", next);
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === "AbortError")
          return;
        setError(
          reason instanceof Error
            ? reason.message
            : "The analysis could not be loaded.",
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [siteId, model, field, threshold, start, end, snapshot, comparisonSnapshot],
  );

  useEffect(() => {
    fetch("/api/sites")
      .then((response) => response.json())
      .then((data: Site[]) => setSites(data))
      .catch(() =>
        setError("Harbour coordinate registry could not be loaded."),
      );
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void refresh(controller.signal), 100);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [refresh]);

  const selected = report?.site;
  const values = useMemo(
    () =>
      Object.fromEntries(
        (report?.comparison ?? []).map((item) => [
          item.site_id,
          item.compliance,
        ]),
      ),
    [report],
  );
  const sectionMeta = nav.find((item) => item.label === section)!;
  const forecast = model.startsWith("ecmwf_");
  const activeField =
    report?.analysisFields.find((item) => item.id === field) ??
    report?.fieldInfo;
  const thresholdField = activeField ?? {
    label: "Maximum wave height",
    unit: "m",
    aggregation: "daily maximum",
    available_models: ["era5_ocean", "ecmwf_wam"],
    minimum_threshold: 0,
    maximum_threshold: 15,
    threshold_step: 0.1,
    default_threshold: 2,
    id: "wave_height_max",
  };

  const changeModel = (next: string) => {
    setModel(next);
    setSnapshot("latest");
    if (next.startsWith("ecmwf_")) {
      setStart(2026);
      setEnd((prev) => Math.max(prev, 2026));
    }
  };
  const selectField = (next: string) => {
    setField(next);
    const config = report?.analysisFields.find((item) => item.id === next);
    if (config) {
      setThreshold(config.default_threshold);
      if (!config.available_models.includes(model)) {
        const nextModel = config.available_models[0];
        setModel(nextModel);
        setSnapshot("latest");
        setStart(nextModel.startsWith("ecmwf_") ? 2026 : 2010);
        setEnd(2026);
      }
    }
  };
  const selectSite = (id: string) => setSiteId(id);
  const exportData = () => {
    const link = document.createElement("a");
    link.href = `/api/analysis?site=${siteId}&model=${model}&field=${field}&threshold=${threshold}&start=${start}&end=${end}&snapshot=${encodeURIComponent(snapshot)}&export=csv`;
    link.download = `harbourscope-${siteId}-${model}-${field}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };
  const share = async () => {
    await navigator.clipboard.writeText(window.location.href);
  };

  return (
    <main className="app-shell">
      <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark">
            <span />
            <span />
            <span />
          </div>
          <div>
            <span className="brand-name">HarbourScope</span>
            <span className="brand-descriptor">COASTAL INTELLIGENCE</span>
          </div>
        </div>
        <div className="workspace-switch">
          <span className="workspace-orb">SL</span>
          <span>
            <b>Sri Lanka</b>
            <small>Research workspace</small>
          </span>
          <span className="chevron">⌄</span>
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav aria-label="Research workspaces">
          {nav.map((item) => (
            <button
              key={item.label}
              onClick={() => {
                setSection(item.label);
                setMenuOpen(false);
              }}
              className={`nav-item ${section === item.label ? "current" : ""}`}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.label === "Overview" && <i className="nav-indicator" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="live-source">
            <span className="live-pulse" />
            <div>
              <b>Daily archive connected</b>
              <small>
                {report?.source.site_count ?? 16} locations · 4 source series
              </small>
            </div>
          </div>
          <a
            className="side-link"
            href="https://huggingface.co/datasets/tharinduperera/sl-fisheries-weather-daily"
            target="_blank"
            rel="noreferrer"
          >
            Source dataset <span>↗</span>
          </a>
          <div className="user-chip">
            <div className="avatar">R</div>
            <div>
              <b>Research mode</b>
              <small>Local workspace</small>
            </div>
            <span className="user-menu">•••</span>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            className="mobile-menu"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Open navigation"
          >
            ☰
          </button>
          <div className="breadcrumb">
            <span>Research workspace</span>
            <i>/</i>
            <b>{section}</b>
          </div>
          <div className="top-actions">
            <div className="source-status">
              <span className="status-dot" />
              {forecast ? "Forecast archive" : "Historical archive"}{" "}
              <span className="status-period">
                {forecast
                  ? (report?.snapshot ?? "latest")
                  : start === end
                    ? String(start)
                    : `${start}–${String(end).slice(-2)}`}
              </span>
            </div>
            <button
              className="icon-button"
              onClick={() => void share()}
              aria-label="Copy a link to this analysis"
              title="Copy link"
            >
              ↗
            </button>
            <button className="export-button" onClick={exportData}>
              <span>↓</span> Export data
            </button>
          </div>
        </header>

        <section className="page-wrap">
          <div className="welcome-row">
            <div>
              <div className="eyebrow">
                <span className="eyebrow-line" />
                {sectionMeta.note}
                <span className="eyebrow-dot">·</span> Sri Lanka
              </div>
              <h1>
                {section === "Overview"
                  ? "The coast, in context."
                  : section === "Accessibility"
                    ? "Historical threshold explorer."
                    : section === "Seasonal observatory"
                      ? "Monsoon, measured."
                      : section === "Weather events"
                        ? "When conditions exceeded."
                        : section === "Scenario laboratory"
                          ? "Test the threshold."
                          : section === "Model comparison"
                            ? "Compare source products."
                            : "A transparent evidence base."}
              </h1>
              <p className="lede">
                {section === "Overview"
                  ? "Explore environmental exposure across 16 coastal sampling locations."
                  : sectionMeta.note +
                    " · Historical environmental conditions from documented source products."}
              </p>
            </div>
            <div className="selection-chip">
              <span className="selection-dot" />
              <div>
                <small>ACTIVE HARBOUR</small>
                <strong>{selected?.name ?? "Loading location…"}</strong>
              </div>
              <span className="chevron">⌄</span>
              <select
                aria-label="Select harbour location"
                value={siteId}
                onChange={(event) => selectSite(event.target.value)}
              >
                {sites.map((item) => (
                  <option key={item.site_id} value={item.site_id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="filterbar">
            <div className="filter-group">
              <label htmlFor="source-model">SOURCE PRODUCT</label>
              <select
                id="source-model"
                value={model}
                onChange={(event) => changeModel(event.target.value)}
              >
                {thresholdField.available_models.map((item) => (
                  <option key={item} value={item}>
                    {modelNames[item]}
                  </option>
                ))}
              </select>
            </div>
            {report && (
              <div className="filter-group">
                <label htmlFor="analysis-field">DAILY MEASURE</label>
                <select
                  id="analysis-field"
                  value={field}
                  onChange={(event) => selectField(event.target.value)}
                >
                  {report.analysisFields.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label} · {item.unit}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {forecast && (
              <div className="filter-group snapshot-select">
                <label htmlFor="snapshot-select">SOURCE SNAPSHOT ID</label>
                <select
                  id="snapshot-select"
                  value={snapshot}
                  onChange={(event) => setSnapshot(event.target.value)}
                >
                  <option value="latest">Latest date-coded snapshot</option>
                  {report?.snapshots.map((item) => (
                    <option key={item} value={item}>
                      {item === "historical"
                        ? "historical · source marker"
                        : item}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="filter-divider" />
            <div className="filter-group year-filter">
              <label htmlFor="start-year">
                {forecast ? "VALID YEAR RANGE" : "HISTORICAL PERIOD"}
              </label>
              <div className="year-selects">
                <select
                  id="start-year"
                  value={start}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setStart(value);
                    if (value > end) setEnd(value);
                  }}
                >
                  {Array.from({ length: 17 }, (_, index) => 2010 + index).map(
                    (year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ),
                  )}
                </select>
                <span>—</span>
                <select
                  aria-label="End year"
                  value={end}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setEnd(value);
                    if (value < start) setStart(value);
                  }}
                >
                  {Array.from({ length: 17 }, (_, index) => 2010 + index).map(
                    (year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ),
                  )}
                </select>
              </div>
            </div>
            <div className="filter-divider" />
            <div className="filter-group threshold-filter">
              <label htmlFor="threshold">
                {thresholdField.aggregation.toUpperCase()} ·{" "}
                {thresholdField.label.toUpperCase()}
              </label>
              <div className="threshold-control">
                <input
                  id="threshold"
                  type="range"
                  min={thresholdField.minimum_threshold}
                  max={thresholdField.maximum_threshold}
                  step={thresholdField.threshold_step}
                  value={threshold}
                  onChange={(event) => setThreshold(Number(event.target.value))}
                />
                <output htmlFor="threshold">
                  {threshold.toFixed(thresholdField.threshold_step < 1 ? 1 : 0)}{" "}
                  <small>{thresholdField.unit}</small>
                </output>
              </div>
            </div>
            <div className="profile-label">
              <span>◎</span> Custom profile <i>Illustrative</i>
            </div>
          </div>

          {error && (
            <div className="error-banner" role="alert">
              <b>Analysis unavailable</b>
              <span>
                {error}. Check that the local dataset has been processed with{" "}
                <code>make process</code>.
              </span>
            </div>
          )}
          {loading && (
            <div className="loading-strip">
              <span /> Updating the historical view…
            </div>
          )}

          {report && (
            <>
              {section === "Overview" && (
                <>
                  <div className="overview-grid">
                    <article className="map-card panel">
                      <div className="panel-heading map-heading">
                        <div>
                          <span className="panel-kicker">
                            01 / GEOGRAPHIC CONTEXT
                          </span>
                          <h2>Coastal sampling network</h2>
                          <p>
                            Offshore model reference points · coordinates from
                            dataset registry
                          </p>
                        </div>
                        <button className="layer-chip">
                          <i className="layer-icon">◉</i> Locations{" "}
                          <span>16</span>
                        </button>
                      </div>
                      {sites.length > 0 ? (
                        <HarbourMap
                          sites={sites}
                          selected={siteId}
                          values={values}
                          onSelect={selectSite}
                        />
                      ) : (
                        <div className="map-loading">
                          Loading verified coordinates…
                        </div>
                      )}
                      <div className="map-footer">
                        <span>
                          <i className="footer-ring" /> Selected location{" "}
                          <b>{selected?.name ?? ""}</b>
                        </span>
                        <span className="map-source-label">
                          OFFSHORE REFERENCE ·{" "}
                          {selected
                            ? `${Number(selected.lat_sea).toFixed(2)}° N, ${Number(selected.lon_sea).toFixed(2)}° E`
                            : ""}
                        </span>
                      </div>
                    </article>
                    <article className="insight-card panel">
                      <div className="panel-heading">
                        <div>
                          <span className="panel-kicker">
                            02 / HISTORICAL INDICATOR
                          </span>
                          <h2>Threshold compliance</h2>
                        </div>
                        <button
                          className="more-button"
                          aria-label="Indicator details"
                          title="Research indicator"
                        >
                          ···
                        </button>
                      </div>
                      <div className="insight-period">
                        <span className="period-dot" />
                        {forecast
                          ? `Snapshot ${report.snapshot ?? "not selected"}`
                          : `${start} — ${end}`}
                        <span className="model-tag">
                          {forecast ? "FORECAST ARCHIVE" : "REANALYSIS"}
                        </span>
                      </div>
                      <div className="compliance-value">
                        {pct(report.metrics.compliance)}
                        <span>of valid days</span>
                      </div>
                      <div className="compliance-track">
                        <span
                          style={{
                            width: `${Math.min(100, report.metrics.compliance ?? 0)}%`,
                          }}
                        />
                      </div>
                      <div className="compliance-note">
                        The {report.fieldInfo.aggregation} value of{" "}
                        {report.fieldInfo.label.toLowerCase()} was at or below{" "}
                        <b>
                          {threshold.toFixed(
                            thresholdField.threshold_step < 1 ? 1 : 0,
                          )}{" "}
                          {report.fieldInfo.unit}
                        </b>
                        .
                      </div>
                      <div className="metric-divider" />
                      <div className="metric-pair">
                        <div>
                          <span>VALID OBSERVATIONS</span>
                          <strong>
                            {report.metrics.valid_days.toLocaleString()}{" "}
                            <small>days</small>
                          </strong>
                        </div>
                        <div>
                          <span>DATA COVERAGE</span>
                          <strong>{pct(report.metrics.coverage)}</strong>
                        </div>
                      </div>
                      <div className="metric-pair second">
                        <div>
                          <span>EXCEEDANCE DAYS</span>
                          <strong>
                            {report.metrics.exceedance_days.toLocaleString()}
                          </strong>
                        </div>
                        <div>
                          <span>UNKNOWN DAYS</span>
                          <strong>
                            {report.metrics.unknown_days.toLocaleString()}
                          </strong>
                        </div>
                      </div>
                      <div className="bounds-note">
                        <span className="bounds-icon">↕</span>
                        <span>
                          Coverage bounds
                          <br />
                          <b>
                            {pct(report.metrics.conservative_compliance)}–
                            {pct(report.metrics.optimistic_compliance)}
                          </b>{" "}
                          across expected dates
                        </span>
                        <span
                          className="tooltip-mark"
                          title="The lower bound treats unknown dates as not meeting criteria; the upper bound treats them as meeting criteria."
                        >
                          i
                        </span>
                      </div>
                    </article>
                  </div>

                  <div className="summary-strip">
                    <div>
                      <span className="summary-icon aqua">⌁</span>
                      <div>
                        <small>
                          MEAN {report.fieldInfo.label.toUpperCase()}
                        </small>
                        <strong>
                          {measurement(
                            report.metrics.mean,
                            report.fieldInfo.unit,
                          )}
                        </strong>
                      </div>
                    </div>
                    <div>
                      <span className="summary-icon sand">◉</span>
                      <div>
                        <small>90TH PERCENTILE · {report.fieldInfo.unit}</small>
                        <strong>
                          {measurement(
                            report.metrics.p90,
                            report.fieldInfo.unit,
                          )}
                        </strong>
                      </div>
                    </div>
                    <div>
                      <span className="summary-icon coral">↗</span>
                      <div>
                        <small>LONGEST QUALIFYING STREAK</small>
                        <strong>
                          {report.metrics.longest_compliant_run_days.toLocaleString()}{" "}
                          <small>days</small>
                        </strong>
                      </div>
                    </div>
                    <div className="summary-source">
                      <small>ACTIVE DATASET</small>
                      <strong>
                        {modelNames[model]} <span>↗</span>
                      </strong>
                      <small>Daily aggregate · source model grid</small>
                    </div>
                  </div>

                  <div className="analytics-grid">
                    <article className="panel chart-panel">
                      <div className="panel-heading">
                        <div>
                          <span className="panel-kicker">
                            03 / DAILY CLIMATE
                          </span>
                          <h2>{report.fieldInfo.label} profile</h2>
                          <p>
                            {report.fieldInfo.aggregation} · historical monthly
                            context
                          </p>
                        </div>
                        <div className="chart-unit">
                          {report.fieldInfo.unit} <span>·</span> monthly mean
                        </div>
                      </div>
                      <TrendChart report={report} threshold={threshold} />
                    </article>
                    <article className="panel season-panel">
                      <div className="panel-heading">
                        <div>
                          <span className="panel-kicker">
                            04 / SEASONAL FINGERPRINT
                          </span>
                          <h2>Monsoon context</h2>
                          <p>Daily compliance by climatological season</p>
                        </div>
                        <button
                          className="arrow-button"
                          onClick={() => setSection("Seasonal observatory")}
                          aria-label="Open seasonal observatory"
                        >
                          ↗
                        </button>
                      </div>
                      <SeasonChart report={report} />
                      <div className="season-footnote">
                        Northeast monsoon spans December–February across
                        calendar years.
                      </div>
                    </article>
                  </div>

                  <div className="analytics-grid lower-grid">
                    <article className="panel rankings-panel">
                      <div className="panel-heading">
                        <div>
                          <span className="panel-kicker">
                            05 / LOCATION COMPARISON
                          </span>
                          <h2>Historical compliance across the coast</h2>
                          <p>
                            Same source, threshold and date range · sorted by
                            valid-day compliance
                          </p>
                        </div>
                        <button
                          className="text-action"
                          onClick={() => setSection("Accessibility")}
                        >
                          View explorer <span>→</span>
                        </button>
                      </div>
                      <ComplianceBars report={report} onSelect={selectSite} />
                    </article>
                    <article className="panel context-panel">
                      <div className="panel-heading">
                        <div>
                          <span className="panel-kicker">
                            06 / READING THIS RESULT
                          </span>
                          <h2>Research context</h2>
                        </div>
                        <span className="context-badge">READ FIRST</span>
                      </div>
                      <div className="context-quote">
                        “{report.site.name} has {pct(report.metrics.compliance)}{" "}
                        of evaluable daily records at or below the selected{" "}
                        {report.fieldInfo.label.toLowerCase()} threshold.”
                      </div>
                      <p>
                        This describes historical environmental threshold
                        compliance at an offshore model reference point. It does
                        not describe actual conditions inside the harbour.
                      </p>
                      <div className="context-link-row">
                        <a
                          href={report.site.coordinate_source_url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Location record <span>↗</span>
                        </a>
                        <span className="coord-readout">
                          {Number(report.site.lat_sea).toFixed(3)}° N ·{" "}
                          {Number(report.site.lon_sea).toFixed(3)}° E
                        </span>
                      </div>
                    </article>
                  </div>
                </>
              )}

              {section === "Accessibility" && (
                <div className="workspace-columns">
                  <article className="panel chart-panel">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          HISTORICAL DAILY MODE
                        </span>
                        <h2>Threshold compliance over time</h2>
                        <p>
                          {report.fieldInfo.aggregation}{" "}
                          {report.fieldInfo.label.toLowerCase()} ·{" "}
                          {report.site.name} ·{" "}
                          {report.metrics.expected_days.toLocaleString()}{" "}
                          expected dates
                        </p>
                      </div>
                    </div>
                    <TrendChart report={report} threshold={threshold} />
                    <div className="analysis-callouts">
                      <div>
                        <b>{report.metrics.meets_days.toLocaleString()}</b>
                        <span>Meets threshold</span>
                      </div>
                      <div>
                        <b>{report.metrics.exceedance_days.toLocaleString()}</b>
                        <span>Exceeds threshold</span>
                      </div>
                      <div>
                        <b>{report.metrics.unknown_days.toLocaleString()}</b>
                        <span>Unknown dates</span>
                      </div>
                      <div>
                        <b>{report.metrics.longest_compliant_run_days}</b>
                        <span>Longest consecutive days</span>
                      </div>
                    </div>
                  </article>
                  <article className="panel rankings-panel">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          16 VERIFIED SOURCE LOCATIONS
                        </span>
                        <h2>Compare harbours</h2>
                        <p>Valid days shown for each location</p>
                      </div>
                    </div>
                    <ComplianceBars report={report} onSelect={selectSite} />
                  </article>
                </div>
              )}

              {section === "Seasonal observatory" && (
                <div className="season-workspace">
                  <article className="panel season-focus">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          MONSOON CLIMATOLOGY
                        </span>
                        <h2>Seasonal environmental suitability</h2>
                        <p>
                          {report.site.name} · {start}–{end} · based on
                          available daily marine records
                        </p>
                      </div>
                      <span className="period-count">
                        {report.metrics.valid_days.toLocaleString()} valid days
                      </span>
                    </div>
                    <SeasonChart report={report} />
                    <div className="season-explainer">
                      <h3>How seasons are grouped</h3>
                      <p>
                        The configured convention assigns December through
                        February to the Northeast monsoon, including December in
                        the cross-year seasonal grouping. The chart pools daily
                        records by the four climatological seasons.
                      </p>
                    </div>
                  </article>
                  <article className="panel month-grid-panel">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          MONTHLY OBSERVATIONS
                        </span>
                        <h2>Calendar-year view</h2>
                        <p>
                          Monthly mean {report.fieldInfo.label.toLowerCase()}{" "}
                          and valid-day count
                        </p>
                      </div>
                    </div>
                    <div className="month-table">
                      {report.monthly.slice(-24).map((row) => (
                        <div className="month-line" key={row.month}>
                          <span>{row.month}</span>
                          <div className="mini-bar-track">
                            <i
                              style={{
                                width: `${Math.min(100, ((row.mean ?? 0) / 4) * 100)}%`,
                              }}
                            />
                          </div>
                          <b>{measurement(row.mean, report.fieldInfo.unit)}</b>
                          <small>{row.count} d</small>
                        </div>
                      ))}
                    </div>
                  </article>
                </div>
              )}

              {section === "Weather events" && (
                <article className="panel events-panel">
                  <div className="panel-heading">
                    <div>
                      <span className="panel-kicker">
                        HISTORICAL THRESHOLD EXCEEDANCES
                      </span>
                      <h2>
                        Episodes beyond{" "}
                        {threshold.toFixed(
                          thresholdField.threshold_step < 1 ? 1 : 0,
                        )}{" "}
                        {report.fieldInfo.unit}
                      </h2>
                      <p>
                        Continuous daily records exceeding the selected{" "}
                        {report.fieldInfo.label.toLowerCase()} threshold ·
                        ranked by duration
                      </p>
                    </div>
                    <span className="period-count">
                      {report.events.length} episodes shown
                    </span>
                  </div>
                  <div className="event-list">
                    {report.events.map((event, index) => (
                      <div
                        className="event-row"
                        key={`${event.start}-${event.end}`}
                      >
                        <span className="event-index">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className="event-dates">
                          <b>{formatDate(event.start)}</b>
                          <small>
                            {event.start === event.end
                              ? "Single day"
                              : `through ${formatDate(event.end)}`}
                          </small>
                        </span>
                        <span className="event-duration">
                          <b>{event.days}</b>
                          <small>days</small>
                        </span>
                        <span className="event-peak">
                          <b>
                            {measurement(event.peak, report.fieldInfo.unit)}
                          </b>
                          <small>peak {report.fieldInfo.aggregation}</small>
                        </span>
                        <span className="event-label">MODELLED EXCEEDANCE</span>
                      </div>
                    ))}
                    {report.events.length === 0 && (
                      <div className="empty-state">
                        No days above this threshold are present in the selected
                        source and period.
                      </div>
                    )}
                  </div>
                  <p className="events-disclaimer">
                    Episodes are derived from the selected daily source values.
                    Consecutive daily exceedances do not establish continuous
                    within-day conditions or documented harbour closures.
                  </p>
                </article>
              )}

              {section === "Scenario laboratory" && (
                <div className="scenario-layout">
                  <article className="panel scenario-main">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          SENSITIVITY TO USER-SELECTED THRESHOLD
                        </span>
                        <h2>How the indicator moves</h2>
                        <p>
                          Change the selected{" "}
                          {report.fieldInfo.label.toLowerCase()} limit in the
                          control bar to rerun results on the same records.
                        </p>
                      </div>
                    </div>
                    <div className="scenario-big">
                      <div>
                        <span>ACTIVE THRESHOLD</span>
                        <strong>
                          {threshold.toFixed(
                            thresholdField.threshold_step < 1 ? 1 : 0,
                          )}
                          <small>{report.fieldInfo.unit}</small>
                        </strong>
                      </div>
                      <span className="scenario-arrow">→</span>
                      <div>
                        <span>VALID-DAY COMPLIANCE</span>
                        <strong>{pct(report.metrics.compliance)}</strong>
                      </div>
                      <span className="scenario-sample">
                        {report.metrics.valid_days.toLocaleString()} fixed
                        observations · {report.site.name}
                      </span>
                    </div>
                    <div className="scenario-range">
                      <span>
                        {thresholdField.minimum_threshold}{" "}
                        {report.fieldInfo.unit}
                      </span>
                      <input
                        aria-label="Adjust threshold sensitivity"
                        type="range"
                        min={thresholdField.minimum_threshold}
                        max={thresholdField.maximum_threshold}
                        step={thresholdField.threshold_step}
                        value={threshold}
                        onChange={(event) =>
                          setThreshold(Number(event.target.value))
                        }
                      />
                      <span>
                        {thresholdField.maximum_threshold}{" "}
                        {report.fieldInfo.unit}
                      </span>
                    </div>
                    <SensitivityChart report={report} />
                  </article>
                  <article className="panel rankings-panel">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">PROFILE CONTEXT</span>
                        <h2>Across locations</h2>
                        <p>Results recalculate at the active threshold</p>
                      </div>
                    </div>
                    <ComplianceBars report={report} onSelect={selectSite} />
                  </article>
                </div>
              )}

              {section === "Model comparison" && (
                <div className="model-workspace">
                  <article className="panel model-main">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          MATCHED DAILY COMPARISON
                        </span>
                        <h2>
                          {modelNames[report.pairedComparison.reference_model]}{" "}
                          × {modelNames[report.pairedComparison.forecast_model]}
                        </h2>
                        <p>
                          Same site and valid date, with one exact source
                          snapshot selected · differences are descriptive.
                        </p>
                      </div>
                    </div>
                    <div className="paired-select">
                      <label htmlFor="comparison-snapshot">
                        {modelNames[report.pairedComparison.forecast_model]}{" "}
                        source snapshot ID
                      </label>
                      <select
                        id="comparison-snapshot"
                        value={comparisonSnapshot}
                        onChange={(event) =>
                          setComparisonSnapshot(event.target.value)
                        }
                      >
                        <option value="latest">
                          Latest date-coded snapshot
                        </option>
                        {report.comparisonSnapshots.map((item) => (
                          <option key={item} value={item}>
                            {item === "historical"
                              ? "historical · source marker"
                              : item}
                          </option>
                        ))}
                      </select>
                      <span>
                        Source snapshot identity is preserved. Choose a
                        date-coded run with overlap to inspect its comparison.
                      </span>
                    </div>
                    <div className="paired-stat-grid">
                      <div>
                        <small>MATCHED DAILY VALUES</small>
                        <strong>
                          {report.pairedComparison.matched_days.toLocaleString()}
                        </strong>
                      </div>
                      <div>
                        <small>MEAN DIFFERENCE</small>
                        <strong>
                          {report.pairedComparison.mean_difference == null
                            ? "—"
                            : `${report.pairedComparison.mean_difference > 0 ? "+" : ""}${report.pairedComparison.mean_difference.toFixed(2)} ${report.fieldInfo.unit}`}
                        </strong>
                        <span>
                          {modelNames[report.pairedComparison.forecast_model]}{" "}
                          minus{" "}
                          {modelNames[report.pairedComparison.reference_model]}
                        </span>
                      </div>
                      <div>
                        <small>MEAN ABSOLUTE DIFFERENCE</small>
                        <strong>
                          {report.pairedComparison.mean_absolute_difference ==
                          null
                            ? "—"
                            : `${report.pairedComparison.mean_absolute_difference.toFixed(2)} ${report.fieldInfo.unit}`}
                        </strong>
                      </div>
                      <div>
                        <small>THRESHOLD AGREEMENT</small>
                        <strong>
                          {pct(report.pairedComparison.threshold_agreement)}
                        </strong>
                        <span>
                          at{" "}
                          {threshold.toFixed(
                            thresholdField.threshold_step < 1 ? 1 : 0,
                          )}{" "}
                          {report.fieldInfo.unit}
                        </span>
                      </div>
                    </div>
                    {report.pairedComparison.matched_days > 0 ? (
                      <div className="paired-date-note">
                        Matched dates: {report.pairedComparison.first_date} —{" "}
                        {report.pairedComparison.last_date}. RMSE{" "}
                        {report.pairedComparison.root_mean_square_difference?.toFixed(
                          2,
                        )}{" "}
                        {report.fieldInfo.unit} · correlation{" "}
                        {report.pairedComparison.correlation?.toFixed(2) ??
                          "not estimable"}
                        .
                      </div>
                    ) : (
                      <div className="notice-box no-pairs">
                        <span>i</span>
                        <div>
                          <b>
                            No matched daily values for this snapshot and
                            period.
                          </b>
                          <p>
                            Choose a date-coded archived snapshot that overlaps
                            the selected ERA5 period. Recent forecasts can be
                            valid after the currently available reanalysis.
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="notice-box">
                      <span>i</span>
                      <div>
                        <b>
                          These statistics do not establish model accuracy or
                          independence.
                        </b>
                        <p>
                          The reference ERA5 series is a reanalysis, not a
                          validation observation. Daily date alignment does not
                          confirm identical spatial grid cells, and the dataset
                          does not publish native-cell metadata for this
                          comparison.
                        </p>
                      </div>
                    </div>
                  </article>
                  <article className="panel model-side">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          ACTIVE RESEARCH SERIES
                        </span>
                        <h2>Snapshot identity</h2>
                      </div>
                    </div>
                    <dl className="source-dl">
                      <div>
                        <dt>Active product</dt>
                        <dd>{modelNames[model]}</dd>
                      </div>
                      <div>
                        <dt>Active snapshot</dt>
                        <dd>{report.snapshot ?? "historical reanalysis"}</dd>
                      </div>
                      <div>
                        <dt>Records</dt>
                        <dd>
                          {report.metrics.valid_days.toLocaleString()} valid
                          daily values
                        </dd>
                      </div>
                      <div>
                        <dt>Source dates</dt>
                        <dd>
                          {report.source.activeModel.first_date} —{" "}
                          {report.source.activeModel.last_date}
                        </dd>
                      </div>
                      <div>
                        <dt>Paired run</dt>
                        <dd>
                          {modelNames[report.pairedComparison.forecast_model]} ·{" "}
                          {report.pairedComparison.snapshot ?? "latest"}
                        </dd>
                      </div>
                    </dl>
                    <button
                      className="outline-button"
                      onClick={() => setSection("Data observatory")}
                    >
                      Inspect source manifest <span>→</span>
                    </button>
                  </article>
                </div>
              )}

              {section === "Data observatory" && (
                <div className="data-workspace">
                  <article className="panel data-main">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          OBSERVED DATA BOUNDARIES
                        </span>
                        <h2>Source registry & coverage</h2>
                        <p>
                          Raw observations are preserved by dataset revision.
                          Derived views retain model and snapshot identity.
                        </p>
                      </div>
                    </div>
                    <div className="dataset-banner">
                      <div className="dataset-seal">HS</div>
                      <div>
                        <small>PRIMARY DAILY DATASET · CC BY 4.0</small>
                        <h3>Sri Lankan Fisheries Weather Daily</h3>
                        <a
                          href="https://huggingface.co/datasets/tharinduperera/sl-fisheries-weather-daily"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open source record ↗
                        </a>
                      </div>
                      <code>{report.source.revision.slice(0, 12)}</code>
                    </div>
                    <div className="source-table">
                      <div className="source-table-head">
                        <span>PRODUCT</span>
                        <span>RECORDS</span>
                        <span>DATE RANGE</span>
                        <span>SNAPSHOTS</span>
                        <span>USE</span>
                      </div>
                      {Object.entries(report.source.models).map(
                        ([id, item]) => (
                          <div className="source-table-row" key={id}>
                            <b>{modelNames[id] ?? id}</b>
                            <span>{item.rows.toLocaleString()}</span>
                            <span>
                              {item.first_date} — {item.last_date}
                            </span>
                            <span>{item.snapshots}</span>
                            <span
                              className={
                                id.startsWith("era5")
                                  ? "tag-reanalysis"
                                  : "tag-forecast"
                              }
                            >
                              {id.startsWith("era5")
                                ? "Reanalysis"
                                : "Forecast"}
                            </span>
                          </div>
                        ),
                      )}
                    </div>
                    <div className="schema-heading">
                      <div>
                        <span className="panel-kicker">
                          DISCOVERED PARQUET SCHEMA
                        </span>
                        <h3>All source columns · 17 fields</h3>
                      </div>
                      <span>
                        {report.source.rows_after_exact_deduplication.toLocaleString()}{" "}
                        exact rows after duplicate removal
                      </span>
                    </div>
                    <div className="schema-grid">
                      {report.fields.map((field) => (
                        <span key={field}>
                          <i />
                          {field}
                        </span>
                      ))}
                    </div>
                  </article>
                  <article className="panel provenance-panel">
                    <div className="panel-heading">
                      <div>
                        <span className="panel-kicker">
                          LOCATION PROVENANCE
                        </span>
                        <h2>16 source locations</h2>
                        <p>
                          Coordinate source and verification state come from the
                          dataset registry.
                        </p>
                      </div>
                    </div>
                    <div className="provenance-card">
                      <span className="provenance-symbol">⌖</span>
                      <strong>{report.site.name}</strong>
                      <small>
                        {report.site.verification_status} ·{" "}
                        {report.site.coastal_sector}
                      </small>
                      <span className="provenance-coord">
                        {Number(report.site.lat_sea).toFixed(4)}°,{" "}
                        {Number(report.site.lon_sea).toFixed(4)}°
                      </span>
                      <a
                        href={report.site.coordinate_source_url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View coordinate source ↗
                      </a>
                    </div>
                    <div className="source-limits">
                      <b>Not available in this local dataset</b>
                      <span>Hourly ERA5 extraction</span>
                      <span>Copernicus Marine wave products</span>
                      <span>GEBCO regional bathymetry</span>
                      <span>Harbour survey geometry</span>
                      <p>
                        These layers remain unavailable until their source
                        workflows are configured and actual files are acquired.
                      </p>
                    </div>
                  </article>
                </div>
              )}
            </>
          )}

          <footer className="disclaimer">
            <span className="disclaimer-symbol">i</span>
            <div>
              <strong>Historical research only.</strong> Environmental threshold
              compliance does not establish navigational safety or actual
              harbour accessibility.
            </div>
            <span className="footer-method">
              Daily aggregates · source: {modelNames[model] ?? model}
            </span>
          </footer>
          <footer className="page-footer">
            <span>
              HARBOURSCOPE <i>·</i> HISTORICAL COASTAL ENVIRONMENT RESEARCH
            </span>
            <span>Source data © Open-Meteo · dataset CC BY 4.0</span>
          </footer>
        </section>
      </div>
    </main>
  );
}

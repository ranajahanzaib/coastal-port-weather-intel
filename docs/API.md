# API

## Browser proxy routes

The Next.js application exposes `GET /api/sites` and `GET /api/analysis` as same-origin proxies to the Go service.

## Go service

The Go service listens on `127.0.0.1:8080` by default. `PORT` chooses a different port, and `HARBOURSCOPE_DATA_DIR` selects its processed-data directory.

### `GET /api/v1/sites`

Returns the site registry records from the processed source metadata, including names, coordinates, source URLs, coastal sector and verification fields.

### `GET /api/v1/analysis`

Parameters:

| Parameter            | Default           | Description                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `site`               | `galle`           | Registered site identifier.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `model`              | Field-compatible  | Must publish the selected field: marine series for wave variables, weather series for atmospheric variables. When omitted, defaults to a product compatible with `field`.                                                                                                                                                                                                                                                          |
| `field`              | `wave_height_max` | Supported daily scalar: wave height/period; wind speed; precipitation sum/hours; temperature; relative humidity; or sea-level pressure. Direction variables are excluded from linear thresholds.                                                                                                                                                                                                                                   |
| `threshold`          | Field-specific    | Inclusive upper threshold in the field's units. Valid range and default are returned in `fieldInfo`.                                                                                                                                                                                                                                                                                                                               |
| `start`, `end`       | `2010`, `2026`    | Inclusive calendar-year range.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `snapshot`           | `latest`          | Exact source snapshot ID for the selected ECMWF product. `latest` selects the latest date-coded snapshot; other source markers remain explicitly selectable and are not treated as latest runs.                                                                                                                                                                                                                                    |
| `comparisonSnapshot` | `latest`          | Selects the latest date-coded snapshot in the compatible ECMWF product (WAM marine or IFS weather), or an exact listed snapshot ID. Non-date source markers such as `historical` remain selectable but are not considered latest runs. Comparison statistics include only same-site, same-local-date pairs within the selected analysis period; the latest run can have no overlap, in which case matched metrics are unavailable. |
| `export=csv`         | —                 | Downloads selected source rows with classification.                                                                                                                                                                                                                                                                                                                                                                                |

The JSON response includes the selected source identity, selected-field metadata and compatible products, denominator metrics, monthly and seasonal series, site comparison, threshold sensitivity curve, exceedance episodes, available source snapshots, schema and matched comparison metrics. Unknown or unsupported fields and model/field combinations return HTTP 400. A year range can include expected dates beyond the available source period; those dates contribute to unknown duration and coverage bounds. Every supported series is daily; fields from different product families are never merged.

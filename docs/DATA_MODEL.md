# Data model

## Daily observation

The pinned source schema contains 17 columns: `site_id`, `date_local`, `model`, `snapshot_id`, `precipitation_sum`, `precipitation_hours`, `wind_speed_10m_max`, `wind_speed_10m_mean`, `wind_direction_10m_dominant`, `temperature_2m_mean`, `temperature_2m_max`, `temperature_2m_min`, `relative_humidity_2m_mean`, `pressure_msl_mean`, `wave_height_max`, `wave_period_max` and `wave_direction_dominant`.

Missing model-variable columns are null. Units follow the source dataset and Open-Meteo variable conventions; the current analytical view explicitly labels wave height in metres. Other fields are preserved but not all are exposed as threshold controls.

## Site registry

`metadata/sites.csv` contains the stable `site_id`, name, site kind, district/coastal-sector descriptors, land/sea coordinates, source URL, source checked date and registry verification status. The map uses `lat_sea` and `lon_sea`; land coordinates are retained in the source metadata.

## Record identity

`(site_id, date_local, model, snapshot_id)` is the observation identity. The pipeline removes exact duplicate rows but never treats different snapshots as independent environmental observations. Reanalysis rows use the source’s `historical` snapshot label; archived forecasts retain their issuance snapshot string.

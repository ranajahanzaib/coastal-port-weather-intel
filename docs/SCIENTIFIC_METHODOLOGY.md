# Scientific methodology

## Daily wave threshold indicator

For a selected location, source model, year interval and threshold `h`, each available daily wave-height maximum is classified as:

- **Meets** when `wave_height_max <= h` (equality meets the threshold).
- **Exceeds** when `wave_height_max > h`.
- **Unknown** when the value is missing or the expected calendar date has no usable record.

Valid-day compliance is `meets / valid days × 100`. Coverage is `valid days / expected calendar days × 100`. The displayed conservative bound is `meets / expected days`; the optimistic bound is `(meets + unknown days) / expected days`. Every result displays the valid and expected day counts.

The source variable is a daily maximum. A day classified as meeting a threshold does not imply every hour of that day was below the threshold. Daily direction is not used for directional-sector compliance.

## Streaks and events

Consecutive qualifying days require adjacent calendar dates. A missing or exceeding date breaks the run. Exceedance episodes use consecutive dates with daily maximum above the threshold and report episode length and peak daily maximum. These are daily events, not continuous hourly windows.

## Seasonal convention

The interface groups months into the configured Sri Lankan climatological seasons: Northeast monsoon (December–February), first inter-monsoon (March–April), southwest monsoon (May–September), and second inter-monsoon (October–November). Seasonal percentages use valid daily observations in each group. The current view pools available years and does not claim a formal trend or anomaly estimate.

## Forecast/reanalysis comparison

The paired comparison matches one explicitly selected ECMWF WAM snapshot to ERA5 marine daily values by site and `date_local`. It reports WAM-minus-ERA5 mean difference, mean absolute difference, root mean square difference, correlation (when estimable) and threshold classification agreement. ERA5 is a reanalysis reference, not ground truth. Daily matching does not prove equivalent native grid cells, and no forecast accuracy or statistical independence claim is made.

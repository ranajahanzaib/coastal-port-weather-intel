# Model comparison

The paired daily comparison is limited to ERA5 marine and one explicitly selected ECMWF WAM forecast snapshot. It matches same-site local dates where both daily wave-height values are present. A snapshot with no dates overlapping the selected reanalysis period returns an explicit empty comparison.

The available statistics are descriptive disagreement metrics only. They do not validate accuracy, establish statistical independence, or account for unreported native grid-cell differences. ECMWF IFS is not exposed in the wave comparison because its available rows in this dataset contain weather variables but no wave-height values.

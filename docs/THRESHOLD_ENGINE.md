# Threshold engine

The production dashboard currently calculates daily wave-height compliance in the Go API. The Rust library at `crates/threshold-engine` adds a duration-aware multi-variable engine for discrete timestamped samples. It supports wave height, wind and gust speed, wave period, restricted circular direction sectors, current speed and water-level limits. Equality meets an upper limit; missing required measurements remain separately visible; a definite exceedance is still classified as an exceedance when another required input is missing. Unknown samples and temporal gaps break continuity.

The Rust engine returns duration-weighted known compliance, coverage and conservative/optimistic bounds. Its tests cover threshold equality, missing values, partial exceedance, wraparound directions, duplicate timestamps, irregular intervals, seasonal year assignment and a hand-calculated fixture also evaluated independently by Python. A user-specified minimum qualifying duration filters only qualifying windows; it does not hide exceedance episodes. The engine is not yet wired into the dashboard API, and the available public source remains daily aggregates.

Profiles are research scenarios. No vessel category is assigned an authoritative operating limit. Daily maxima cannot establish hourly compliance.

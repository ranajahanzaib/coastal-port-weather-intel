//! Deterministic, duration-aware threshold classification for discrete marine samples.
//! This engine never fills missing intervals or treats samples as continuous between gaps.

use chrono::{DateTime, Datelike, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Meets,
    Exceeds,
    Unknown,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct DirectionSector {
    /// Inclusive compass degrees, clockwise from north, in [0, 360).
    pub start_deg: f64,
    pub end_deg: f64,
}

impl DirectionSector {
    pub fn contains(&self, direction_deg: f64) -> bool {
        let direction = normalize_degrees(direction_deg);
        let start = normalize_degrees(self.start_deg);
        let end = normalize_degrees(self.end_deg);
        if start <= end {
            (start..=end).contains(&direction)
        } else {
            direction >= start || direction <= end
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct ThresholdProfile {
    pub max_wave_height_m: Option<f64>,
    pub max_wind_speed_m_s: Option<f64>,
    pub max_wind_gust_m_s: Option<f64>,
    pub min_wave_period_s: Option<f64>,
    pub max_wave_period_s: Option<f64>,
    /// Directions in any listed sector are classified as exceedances.
    pub restricted_wave_directions: Vec<DirectionSector>,
    pub max_current_speed_m_s: Option<f64>,
    pub min_water_level_m: Option<f64>,
    pub max_water_level_m: Option<f64>,
    pub minimum_continuous_duration_seconds: Option<i64>,
}

impl ThresholdProfile {
    fn has_condition(&self) -> bool {
        self.max_wave_height_m.is_some()
            || self.max_wind_speed_m_s.is_some()
            || self.max_wind_gust_m_s.is_some()
            || self.min_wave_period_s.is_some()
            || self.max_wave_period_s.is_some()
            || !self.restricted_wave_directions.is_empty()
            || self.max_current_speed_m_s.is_some()
            || self.min_water_level_m.is_some()
            || self.max_water_level_m.is_some()
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct EnvironmentalSample {
    pub timestamp: DateTime<Utc>,
    /// Duration represented by this sample. It must be positive and is never inferred.
    pub duration_seconds: i64,
    pub wave_height_m: Option<f64>,
    pub wind_speed_m_s: Option<f64>,
    pub wind_gust_m_s: Option<f64>,
    pub wave_period_s: Option<f64>,
    pub wave_direction_deg: Option<f64>,
    pub current_speed_m_s: Option<f64>,
    pub water_level_m: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Classification {
    pub status: Status,
    pub exceeding_variables: Vec<String>,
    pub missing_variables: Vec<String>,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum EngineError {
    #[error("profile has no enabled environmental condition")]
    EmptyProfile,
    #[error("profile contains a non-finite or invalid threshold: {0}")]
    InvalidThreshold(&'static str),
    #[error("sample duration must be positive at {0}")]
    InvalidDuration(String),
    #[error("duplicate sample timestamp: {0}")]
    DuplicateTimestamp(String),
}

fn normalize_degrees(value: f64) -> f64 {
    value.rem_euclid(360.0)
}

fn valid_optional(value: Option<f64>) -> bool {
    value.is_none_or(f64::is_finite)
}

pub fn validate_profile(profile: &ThresholdProfile) -> Result<(), EngineError> {
    if !profile.has_condition() {
        return Err(EngineError::EmptyProfile);
    }
    for (name, value) in [
        ("max_wave_height_m", profile.max_wave_height_m),
        ("max_wind_speed_m_s", profile.max_wind_speed_m_s),
        ("max_wind_gust_m_s", profile.max_wind_gust_m_s),
        ("min_wave_period_s", profile.min_wave_period_s),
        ("max_wave_period_s", profile.max_wave_period_s),
        ("max_current_speed_m_s", profile.max_current_speed_m_s),
        ("min_water_level_m", profile.min_water_level_m),
        ("max_water_level_m", profile.max_water_level_m),
    ] {
        if !valid_optional(value) || value.is_some_and(|v| v < 0.0) && !name.contains("water_level")
        {
            return Err(EngineError::InvalidThreshold(name));
        }
    }
    if let (Some(min), Some(max)) = (profile.min_wave_period_s, profile.max_wave_period_s)
        && min > max
    {
        return Err(EngineError::InvalidThreshold("wave_period_range"));
    }
    if let (Some(min), Some(max)) = (profile.min_water_level_m, profile.max_water_level_m)
        && min > max
    {
        return Err(EngineError::InvalidThreshold("water_level_range"));
    }
    if profile
        .minimum_continuous_duration_seconds
        .is_some_and(|v| v <= 0)
    {
        return Err(EngineError::InvalidThreshold(
            "minimum_continuous_duration_seconds",
        ));
    }
    for sector in &profile.restricted_wave_directions {
        if !sector.start_deg.is_finite() || !sector.end_deg.is_finite() {
            return Err(EngineError::InvalidThreshold("restricted_wave_directions"));
        }
    }
    Ok(())
}

/// Missing values are preserved separately. A definite exceedance remains Exceeds even when
/// another enabled variable is missing; otherwise any missing required variable yields Unknown.
pub fn classify(
    sample: &EnvironmentalSample,
    profile: &ThresholdProfile,
) -> Result<Classification, EngineError> {
    validate_profile(profile)?;
    let mut exceeding = BTreeSet::new();
    let mut missing = BTreeSet::new();
    macro_rules! check_max {
        ($limit:expr, $value:expr, $name:literal) => {
            if let Some(limit) = $limit {
                match $value {
                    Some(value) if value.is_finite() && value > limit => {
                        exceeding.insert($name.to_string());
                    }
                    Some(value) if value.is_finite() => {}
                    _ => {
                        missing.insert($name.to_string());
                    }
                }
            }
        };
    }
    macro_rules! check_min {
        ($limit:expr, $value:expr, $name:literal) => {
            if let Some(limit) = $limit {
                match $value {
                    Some(value) if value.is_finite() && value < limit => {
                        exceeding.insert($name.to_string());
                    }
                    Some(value) if value.is_finite() => {}
                    _ => {
                        missing.insert($name.to_string());
                    }
                }
            }
        };
    }
    check_max!(
        profile.max_wave_height_m,
        sample.wave_height_m,
        "wave_height"
    );
    check_max!(
        profile.max_wind_speed_m_s,
        sample.wind_speed_m_s,
        "wind_speed"
    );
    check_max!(profile.max_wind_gust_m_s, sample.wind_gust_m_s, "wind_gust");
    check_min!(
        profile.min_wave_period_s,
        sample.wave_period_s,
        "wave_period"
    );
    check_max!(
        profile.max_wave_period_s,
        sample.wave_period_s,
        "wave_period"
    );
    check_max!(
        profile.max_current_speed_m_s,
        sample.current_speed_m_s,
        "current_speed"
    );
    check_min!(
        profile.min_water_level_m,
        sample.water_level_m,
        "water_level"
    );
    check_max!(
        profile.max_water_level_m,
        sample.water_level_m,
        "water_level"
    );
    if !profile.restricted_wave_directions.is_empty() {
        match sample.wave_direction_deg.filter(|v| v.is_finite()) {
            Some(direction)
                if profile
                    .restricted_wave_directions
                    .iter()
                    .any(|sector| sector.contains(direction)) =>
            {
                exceeding.insert("wave_direction".into());
            }
            Some(_) => {}
            None => {
                missing.insert("wave_direction".into());
            }
        }
    }
    let status = if !exceeding.is_empty() {
        Status::Exceeds
    } else if !missing.is_empty() {
        Status::Unknown
    } else {
        Status::Meets
    };
    Ok(Classification {
        status,
        exceeding_variables: exceeding.into_iter().collect(),
        missing_variables: missing.into_iter().collect(),
    })
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Window {
    pub status: Status,
    pub start: DateTime<Utc>,
    /// Exclusive end timestamp.
    pub end: DateTime<Utc>,
    pub duration_seconds: i64,
    pub interval_count: usize,
    pub peak_wave_height_m: Option<f64>,
    pub max_wind_speed_m_s: Option<f64>,
    pub dominant_exceedance_variables: Vec<String>,
    pub truncated_at_start: bool,
    pub truncated_at_end: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Analysis {
    pub classifications: Vec<Classification>,
    pub windows: Vec<Window>,
    pub expected_duration_seconds: i64,
    pub meets_duration_seconds: i64,
    pub exceeds_duration_seconds: i64,
    pub unknown_duration_seconds: i64,
    pub determinate_compliance_percent: Option<f64>,
    pub conservative_compliance_percent: Option<f64>,
    pub optimistic_compliance_percent: Option<f64>,
    pub coverage_percent: Option<f64>,
}

fn close_window(
    samples: &[EnvironmentalSample],
    classifications: &[Classification],
    start: usize,
    end_exclusive: usize,
    truncated_at_start: bool,
    truncated_at_end: bool,
) -> Window {
    let selected = &samples[start..end_exclusive];
    let duration = selected.iter().map(|s| s.duration_seconds).sum::<i64>();
    let peak_wave = selected
        .iter()
        .filter_map(|s| s.wave_height_m)
        .filter(|v| v.is_finite())
        .reduce(f64::max);
    let max_wind = selected
        .iter()
        .filter_map(|s| s.wind_speed_m_s)
        .filter(|v| v.is_finite())
        .reduce(f64::max);
    let variables = classifications[start..end_exclusive]
        .iter()
        .flat_map(|c| c.exceeding_variables.iter().cloned())
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    Window {
        status: classifications[start].status,
        start: selected[0].timestamp,
        end: selected.last().expect("non-empty window").timestamp
            + Duration::seconds(selected.last().expect("non-empty window").duration_seconds),
        duration_seconds: duration,
        interval_count: selected.len(),
        peak_wave_height_m: peak_wave,
        max_wind_speed_m_s: max_wind,
        dominant_exceedance_variables: variables,
        truncated_at_start,
        truncated_at_end,
    }
}

/// Classifies each discrete interval, measures known coverage and identifies contiguous known
/// windows. Unknown or temporally discontinuous intervals always break a window.
pub fn analyze(
    samples: &[EnvironmentalSample],
    profile: &ThresholdProfile,
) -> Result<Analysis, EngineError> {
    validate_profile(profile)?;
    let mut seen = BTreeSet::new();
    for sample in samples {
        if sample.duration_seconds <= 0 {
            return Err(EngineError::InvalidDuration(sample.timestamp.to_rfc3339()));
        }
        if !seen.insert(sample.timestamp) {
            return Err(EngineError::DuplicateTimestamp(
                sample.timestamp.to_rfc3339(),
            ));
        }
    }
    let classifications = samples
        .iter()
        .map(|s| classify(s, profile))
        .collect::<Result<Vec<_>, _>>()?;
    let mut windows = Vec::new();
    let mut start: Option<usize> = None;
    for i in 0..samples.len() {
        let contiguous = i == 0
            || samples[i - 1].timestamp + Duration::seconds(samples[i - 1].duration_seconds)
                == samples[i].timestamp;
        let same_known_status = classifications[i].status != Status::Unknown
            && start.is_some_and(|s| classifications[s].status == classifications[i].status)
            && contiguous;
        if !same_known_status {
            if let Some(s) = start.take() {
                let prior = i - 1;
                windows.push(close_window(
                    samples,
                    &classifications,
                    s,
                    i,
                    s == 0,
                    prior + 1 == samples.len(),
                ));
            }
            if classifications[i].status != Status::Unknown {
                start = Some(i);
            }
        }
    }
    if let Some(s) = start {
        windows.push(close_window(
            samples,
            &classifications,
            s,
            samples.len(),
            s == 0,
            true,
        ));
    }
    let meets = samples
        .iter()
        .zip(&classifications)
        .filter(|(_, c)| c.status == Status::Meets)
        .map(|(s, _)| s.duration_seconds)
        .sum::<i64>();
    let exceeds = samples
        .iter()
        .zip(&classifications)
        .filter(|(_, c)| c.status == Status::Exceeds)
        .map(|(s, _)| s.duration_seconds)
        .sum::<i64>();
    let unknown = samples
        .iter()
        .zip(&classifications)
        .filter(|(_, c)| c.status == Status::Unknown)
        .map(|(s, _)| s.duration_seconds)
        .sum::<i64>();
    let total = meets + exceeds + unknown;
    let determinate = meets + exceeds;
    let percent = |numerator: i64, denominator: i64| {
        (denominator > 0).then(|| numerator as f64 * 100.0 / denominator as f64)
    };
    let minimum = profile.minimum_continuous_duration_seconds.unwrap_or(0);
    windows.retain(|w| w.status == Status::Exceeds || w.duration_seconds >= minimum);
    Ok(Analysis {
        classifications,
        windows,
        expected_duration_seconds: total,
        meets_duration_seconds: meets,
        exceeds_duration_seconds: exceeds,
        unknown_duration_seconds: unknown,
        determinate_compliance_percent: percent(meets, determinate),
        conservative_compliance_percent: percent(meets, total),
        optimistic_compliance_percent: percent(meets + unknown, total),
        coverage_percent: percent(determinate, total),
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SriLankanSeason {
    NortheastMonsoon,
    FirstIntermonsoon,
    SouthwestMonsoon,
    SecondIntermonsoon,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct SeasonYear {
    pub season: SriLankanSeason,
    pub season_year: i32,
}

/// December belongs to the following January-February northeast-monsoon season year.
pub fn sri_lankan_season(date: chrono::NaiveDate) -> SeasonYear {
    let month = date.month();
    let season = match month {
        12 | 1 | 2 => SriLankanSeason::NortheastMonsoon,
        3 | 4 => SriLankanSeason::FirstIntermonsoon,
        5..=9 => SriLankanSeason::SouthwestMonsoon,
        _ => SriLankanSeason::SecondIntermonsoon,
    };
    SeasonYear {
        season,
        season_year: if month == 12 {
            date.year() + 1
        } else {
            date.year()
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn at(hour: i64, wave: Option<f64>, wind: Option<f64>) -> EnvironmentalSample {
        EnvironmentalSample {
            timestamp: Utc.with_ymd_and_hms(2024, 1, 1, 0, 0, 0).unwrap() + Duration::hours(hour),
            duration_seconds: 3600,
            wave_height_m: wave,
            wind_speed_m_s: wind,
            ..Default::default()
        }
    }
    fn profile() -> ThresholdProfile {
        ThresholdProfile {
            max_wave_height_m: Some(2.0),
            max_wind_speed_m_s: Some(10.0),
            ..Default::default()
        }
    }

    #[test]
    fn equality_meets_and_above_exceeds() {
        assert_eq!(
            classify(&at(0, Some(2.0), Some(10.0)), &profile())
                .unwrap()
                .status,
            Status::Meets
        );
        assert_eq!(
            classify(&at(0, Some(2.0001), Some(4.0)), &profile())
                .unwrap()
                .status,
            Status::Exceeds
        );
    }

    #[test]
    fn missing_is_unknown_but_definite_exceedance_survives() {
        let unknown = classify(&at(0, None, Some(3.0)), &profile()).unwrap();
        assert_eq!(unknown.status, Status::Unknown);
        assert_eq!(unknown.missing_variables, vec!["wave_height"]);
        let definite = classify(&at(0, Some(3.0), None), &profile()).unwrap();
        assert_eq!(definite.status, Status::Exceeds);
        assert_eq!(definite.missing_variables, vec!["wind_speed"]);
    }

    #[test]
    fn wraparound_direction_sector_handles_north() {
        let profile = ThresholdProfile {
            restricted_wave_directions: vec![DirectionSector {
                start_deg: 350.0,
                end_deg: 10.0,
            }],
            ..Default::default()
        };
        assert_eq!(
            classify(
                &EnvironmentalSample {
                    wave_direction_deg: Some(0.0),
                    ..at(0, None, None)
                },
                &profile
            )
            .unwrap()
            .status,
            Status::Exceeds
        );
        assert_eq!(
            classify(
                &EnvironmentalSample {
                    wave_direction_deg: Some(180.0),
                    ..at(0, None, None)
                },
                &profile
            )
            .unwrap()
            .status,
            Status::Meets
        );
    }

    #[test]
    fn gaps_unknowns_and_irregular_starts_break_continuity() {
        let samples = vec![
            at(0, Some(1.0), Some(1.0)),
            at(1, Some(1.0), Some(1.0)),
            at(3, Some(1.0), Some(1.0)),
            at(4, None, Some(2.0)),
            at(5, Some(1.0), Some(2.0)),
        ];
        let result = analyze(&samples, &profile()).unwrap();
        assert_eq!(result.windows.len(), 3);
        assert_eq!(result.windows[0].duration_seconds, 7200);
        assert_eq!(result.windows[1].duration_seconds, 3600);
        assert_eq!(result.unknown_duration_seconds, 3600);
        assert_eq!(result.coverage_percent, Some(80.0));
    }

    #[test]
    fn thresholds_have_coverage_bounds_and_duration_weighting() {
        let samples = vec![
            at(0, Some(1.0), Some(1.0)),
            at(1, Some(3.0), Some(1.0)),
            at(2, None, Some(1.0)),
        ];
        let result = analyze(&samples, &profile()).unwrap();
        assert_eq!(result.determinate_compliance_percent, Some(50.0));
        assert!((result.conservative_compliance_percent.unwrap() - 100.0 / 3.0).abs() < 1e-10);
        assert!((result.optimistic_compliance_percent.unwrap() - 200.0 / 3.0).abs() < 1e-10);
    }

    #[test]
    fn duplicate_timestamps_are_rejected() {
        assert!(matches!(
            analyze(
                &[at(0, Some(1.0), Some(1.0)), at(0, Some(1.0), Some(1.0))],
                &profile()
            ),
            Err(EngineError::DuplicateTimestamp(_))
        ));
    }

    #[test]
    fn minimum_duration_filters_only_qualifying_windows() {
        let profile = ThresholdProfile {
            minimum_continuous_duration_seconds: Some(2 * 3600),
            ..profile()
        };
        let samples = vec![
            at(0, Some(1.0), Some(1.0)),
            at(1, Some(3.0), Some(1.0)),
            at(2, Some(1.0), Some(1.0)),
            at(3, Some(1.0), Some(1.0)),
        ];
        let result = analyze(&samples, &profile).unwrap();
        assert_eq!(result.windows.len(), 2);
        assert_eq!(result.windows[0].status, Status::Exceeds);
        assert_eq!(result.windows[1].status, Status::Meets);
        assert_eq!(result.windows[1].duration_seconds, 7200);
    }

    #[test]
    fn december_rolls_into_northeast_season_year() {
        let key = sri_lankan_season(chrono::NaiveDate::from_ymd_opt(2024, 12, 31).unwrap());
        assert_eq!(key.season, SriLankanSeason::NortheastMonsoon);
        assert_eq!(key.season_year, 2025);
    }
}

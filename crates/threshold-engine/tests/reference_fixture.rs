use chrono::{Duration, TimeZone, Utc};
use serde::Deserialize;
use threshold_engine::{EnvironmentalSample, Status, ThresholdProfile, analyze};

#[derive(Deserialize)]
struct Fixture {
    profile: ThresholdProfile,
    samples: Vec<FixtureSample>,
    expected_durations_seconds: ExpectedDurations,
    expected_determinate_compliance_percent: f64,
    expected_coverage_percent: f64,
    expected_conservative_compliance_percent: f64,
    expected_optimistic_compliance_percent: f64,
}

#[derive(Deserialize)]
struct FixtureSample {
    wave_height_m: Option<f64>,
    wind_speed_m_s: Option<f64>,
    duration_seconds: i64,
    expected: String,
}

#[derive(Deserialize)]
struct ExpectedDurations {
    meets: i64,
    exceeds: i64,
    unknown: i64,
}

#[test]
fn rust_engine_matches_shared_hand_calculated_reference_fixture() {
    let fixture: Fixture = serde_json::from_str(include_str!(
        "../../../tests/fixtures/threshold-reference.json"
    ))
    .unwrap();
    let start = Utc.with_ymd_and_hms(2024, 1, 1, 0, 0, 0).unwrap();
    let samples = fixture
        .samples
        .iter()
        .enumerate()
        .map(|(i, row)| EnvironmentalSample {
            timestamp: start + Duration::seconds(i as i64 * row.duration_seconds),
            duration_seconds: row.duration_seconds,
            wave_height_m: row.wave_height_m,
            wind_speed_m_s: row.wind_speed_m_s,
            ..Default::default()
        })
        .collect::<Vec<_>>();
    let analysis = analyze(&samples, &fixture.profile).unwrap();
    let statuses = analysis
        .classifications
        .iter()
        .map(|item| match item.status {
            Status::Meets => "meets",
            Status::Exceeds => "exceeds",
            Status::Unknown => "unknown",
        })
        .collect::<Vec<_>>();
    assert_eq!(
        statuses,
        fixture
            .samples
            .iter()
            .map(|row| row.expected.as_str())
            .collect::<Vec<_>>()
    );
    assert_eq!(
        analysis.meets_duration_seconds,
        fixture.expected_durations_seconds.meets
    );
    assert_eq!(
        analysis.exceeds_duration_seconds,
        fixture.expected_durations_seconds.exceeds
    );
    assert_eq!(
        analysis.unknown_duration_seconds,
        fixture.expected_durations_seconds.unknown
    );
    assert!(
        (analysis.determinate_compliance_percent.unwrap()
            - fixture.expected_determinate_compliance_percent)
            .abs()
            < 1e-10
    );
    assert!((analysis.coverage_percent.unwrap() - fixture.expected_coverage_percent).abs() < 1e-10);
    assert!(
        (analysis.conservative_compliance_percent.unwrap()
            - fixture.expected_conservative_compliance_percent)
            .abs()
            < 1e-10
    );
    assert!(
        (analysis.optimistic_compliance_percent.unwrap()
            - fixture.expected_optimistic_compliance_percent)
            .abs()
            < 1e-10
    );
}

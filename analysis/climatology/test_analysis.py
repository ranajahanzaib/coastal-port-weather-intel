"""Hand-checkable reference tests for daily environmental threshold semantics."""

import json
import unittest
from datetime import date, timedelta
from pathlib import Path


def classify(value: float | None, threshold: float) -> str:
    if value is None:
        return "unknown"
    return "meets" if value <= threshold else "exceeds"


def season(month: int) -> str:
    if month in (12, 1, 2):
        return "Northeast monsoon"
    if month in (3, 4):
        return "First inter-monsoon"
    if month in (5, 6, 7, 8, 9):
        return "Southwest monsoon"
    return "Second inter-monsoon"


def longest_streak(days: list[tuple[date, bool]]) -> int:
    longest = current = 0
    prior = None
    for day, compliant in sorted(days):
        if compliant and (prior is None or day == prior + timedelta(days=1)):
            current += 1
        elif compliant:
            current = 1
        else:
            current = 0
        longest = max(longest, current)
        prior = day
    return longest


class TestDailyAnalysis(unittest.TestCase):
    def test_threshold_equality_and_missing_values(self) -> None:
        self.assertEqual(classify(2.0, 2.0), "meets")
        self.assertEqual(classify(2.01, 2.0), "exceeds")
        self.assertEqual(classify(None, 2.0), "unknown")

    def test_cross_year_monsoon_grouping(self) -> None:
        self.assertEqual(season(12), season(1))
        self.assertEqual(season(1), season(2))
        self.assertEqual(season(9), "Southwest monsoon")
        self.assertEqual(season(10), "Second inter-monsoon")

    def test_missing_day_breaks_continuous_daily_window(self) -> None:
        days = [
            (date(2024, 1, 1), True),
            (date(2024, 1, 3), True),
            (date(2024, 1, 4), True),
        ]
        self.assertEqual(longest_streak(days), 2)

    def test_shared_hand_calculated_fixture_matches_rust_reference(self) -> None:
        fixture_path = Path(__file__).resolve().parents[2] / "tests/fixtures/threshold-reference.json"
        fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
        threshold_wave = fixture["profile"]["max_wave_height_m"]
        threshold_wind = fixture["profile"]["max_wind_speed_m_s"]
        durations = {"meets": 0, "exceeds": 0, "unknown": 0}
        statuses = []
        for sample in fixture["samples"]:
            classification = [
                classify(sample["wave_height_m"], threshold_wave),
                classify(sample["wind_speed_m_s"], threshold_wind),
            ]
            status = "exceeds" if "exceeds" in classification else "unknown" if "unknown" in classification else "meets"
            statuses.append(status)
            durations[status] += sample["duration_seconds"]
        self.assertEqual(statuses, [sample["expected"] for sample in fixture["samples"]])
        self.assertEqual(durations, fixture["expected_durations_seconds"])
        determinate = durations["meets"] + durations["exceeds"]
        total = determinate + durations["unknown"]
        self.assertAlmostEqual(100 * durations["meets"] / determinate, fixture["expected_determinate_compliance_percent"])
        self.assertAlmostEqual(100 * determinate / total, fixture["expected_coverage_percent"])
        self.assertAlmostEqual(100 * durations["meets"] / total, fixture["expected_conservative_compliance_percent"])
        self.assertAlmostEqual(100 * (durations["meets"] + durations["unknown"]) / total, fixture["expected_optimistic_compliance_percent"])


if __name__ == "__main__":
    unittest.main()

package main

import (
	"math"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func number(value float64) *float64 { return &value }

func TestThresholdBoundaryAndMissingValue(t *testing.T) {
	if got := classify(number(2), 2); got != "meets" {
		t.Fatalf("equality should meet the threshold, got %q", got)
	}
	if got := classify(number(2.001), 2); got != "exceeds" {
		t.Fatalf("value above threshold should exceed, got %q", got)
	}
	if got := classify(nil, 2); got != "unknown" {
		t.Fatalf("missing values should remain unknown, got %q", got)
	}
}

func TestDailySummaryAgainstPinnedDataset(t *testing.T) {
	source, err := newStore("../../data/processed")
	if err != nil {
		t.Fatal(err)
	}
	query := url.Values{"site": {"galle"}, "model": {"era5_ocean"}, "threshold": {"2"}, "start": {"2010"}, "end": {"2026"}, "comparisonSnapshot": {"2026-11-01"}}
	result, err := buildResponse(source, query)
	if err != nil {
		t.Fatal(err)
	}
	metrics := result["metrics"].(map[string]any)
	if metrics["expected_days"] != 6209 || metrics["valid_days"] != 6173 || metrics["unknown_days"] != 36 {
		t.Fatalf("unexpected pinned daily denominators: %#v", metrics)
	}
	if difference := math.Abs(metrics["compliance"].(float64) - 75.1498461040013); difference > 1e-10 {
		t.Fatalf("unexpected daily compliance: %.14f", metrics["compliance"])
	}
	paired := result["pairedComparison"].(map[string]any)
	if paired["matched_days"] != 7 || paired["snapshot"] != "2026-11-01" {
		t.Fatalf("forecast rows were not kept to the selected snapshot: %#v", paired)
	}
}

func TestForecastSnapshotIsSelectedNotPooled(t *testing.T) {
	source, err := newStore("../../data/processed")
	if err != nil {
		t.Fatal(err)
	}
	query := url.Values{"site": {"galle"}, "model": {"ecmwf_wam"}, "threshold": {"2"}, "start": {"2026"}, "end": {"2026"}, "snapshot": {"2026-11-01"}, "comparisonSnapshot": {"latest"}}
	result, err := buildResponse(source, query)
	if err != nil {
		t.Fatal(err)
	}
	if result["snapshot"] != "2026-11-01" {
		t.Fatalf("expected selected forecast snapshot, got %#v", result["snapshot"])
	}
	metrics := result["metrics"].(map[string]any)
	if metrics["expected_days"] != 7 {
		t.Fatalf("selected snapshot should contain its own 7-day window, got %#v", metrics["expected_days"])
	}
}

func TestLatestSnapshotPrefersDatedRunsOverHistoricalMarker(t *testing.T) {
	snapshots := filteredSnapshots([]record{
		{Snapshot: "historical"},
		{Snapshot: "2026-10-08"},
		{Snapshot: "2026-12-01"},
	})
	if got := latestSnapshot(snapshots); got != "2026-12-01" {
		t.Fatalf("latest should use the latest date-coded snapshot, got %q from %#v", got, snapshots)
	}
	if snapshots[0] != "historical" {
		t.Fatalf("the untyped source marker should not be ordered after dated snapshots: %#v", snapshots)
	}
}

func TestDailyWeatherFieldAnalysisUsesItsOwnUnitAndThresholdDomain(t *testing.T) {
	source, err := newStore("../../data/processed")
	if err != nil {
		t.Fatal(err)
	}
	query := url.Values{"site": {"galle"}, "field": {"temperature_2m_mean"}, "threshold": {"30"}, "start": {"2010"}, "end": {"2010"}}
	result, err := buildResponse(source, query)
	if err != nil {
		t.Fatal(err)
	}
	if result["field"] != "temperature_2m_mean" {
		t.Fatalf("wrong field in response: %#v", result["field"])
	}
	if result["model"] != "era5" {
		t.Fatalf("expected the weather product compatible with the field, got %#v", result["model"])
	}
	field := result["fieldInfo"].(analysisField)
	if field.Unit != "°C" || field.DefaultThreshold != 30 {
		t.Fatalf("unexpected weather field metadata: %#v", field)
	}
	metrics := result["metrics"].(map[string]any)
	if metrics["valid_days"].(int) == 0 {
		t.Fatal("expected valid temperature records from the pinned dataset")
	}
	sensitivity := result["sensitivity"].([]map[string]any)
	if sensitivity[0]["threshold"] != field.MinimumThreshold || sensitivity[len(sensitivity)-1]["threshold"] != field.MaximumThreshold {
		t.Fatalf("sensitivity limits do not match the selected variable: %#v", sensitivity)
	}
}

func TestUnsupportedAnalysisFieldIsAClientError(t *testing.T) {
	source, err := newStore("../../data/processed")
	if err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodGet, "/api/v1/analysis?field=wind_direction_10m_dominant", nil)
	response := httptest.NewRecorder()
	source.handler(response, request)
	if response.Code != http.StatusBadRequest || !strings.Contains(response.Body.String(), "unsupported analysis field") {
		t.Fatalf("expected HTTP 400 for an unsupported field, got %d: %s", response.Code, response.Body.String())
	}
}

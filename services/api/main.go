package main

import (
	"compress/gzip"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

type record struct {
	SiteID                 string   `json:"site_id"`
	Date                   string   `json:"date_local"`
	Model                  string   `json:"model"`
	Snapshot               string   `json:"snapshot_id"`
	WaveHeightMax          *float64 `json:"wave_height_max"`
	WavePeriodMax          *float64 `json:"wave_period_max"`
	WaveDirectionDominant  *float64 `json:"wave_direction_dominant"`
	WindSpeed10mMax        *float64 `json:"wind_speed_10m_max"`
	WindSpeed10mMean       *float64 `json:"wind_speed_10m_mean"`
	PrecipitationSum       *float64 `json:"precipitation_sum"`
	PrecipitationHours     *float64 `json:"precipitation_hours"`
	Temperature2mMean      *float64 `json:"temperature_2m_mean"`
	Temperature2mMax       *float64 `json:"temperature_2m_max"`
	Temperature2mMin       *float64 `json:"temperature_2m_min"`
	RelativeHumidity2mMean *float64 `json:"relative_humidity_2m_mean"`
	PressureMslMean        *float64 `json:"pressure_msl_mean"`
}

type analysisField struct {
	ID               string   `json:"id"`
	Label            string   `json:"label"`
	Unit             string   `json:"unit"`
	Aggregation      string   `json:"aggregation"`
	AvailableModels  []string `json:"available_models"`
	MinimumThreshold float64  `json:"minimum_threshold"`
	MaximumThreshold float64  `json:"maximum_threshold"`
	ThresholdStep    float64  `json:"threshold_step"`
	DefaultThreshold float64  `json:"default_threshold"`
}

type badRequestError string

func (e badRequestError) Error() string { return string(e) }

var analysisFields = []analysisField{
	{ID: "wave_height_max", Label: "Maximum wave height", Unit: "m", Aggregation: "daily maximum", AvailableModels: []string{"era5_ocean", "ecmwf_wam"}, MinimumThreshold: 0, MaximumThreshold: 15, ThresholdStep: 0.1, DefaultThreshold: 2},
	{ID: "wave_period_max", Label: "Maximum wave period", Unit: "s", Aggregation: "daily maximum", AvailableModels: []string{"era5_ocean", "ecmwf_wam"}, MinimumThreshold: 0, MaximumThreshold: 30, ThresholdStep: 0.5, DefaultThreshold: 12},
	{ID: "wind_speed_10m_max", Label: "Maximum 10 m wind speed", Unit: "m/s", Aggregation: "daily maximum", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: 0, MaximumThreshold: 80, ThresholdStep: 0.5, DefaultThreshold: 12},
	{ID: "wind_speed_10m_mean", Label: "Mean 10 m wind speed", Unit: "m/s", Aggregation: "daily mean", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: 0, MaximumThreshold: 50, ThresholdStep: 0.5, DefaultThreshold: 8},
	{ID: "precipitation_sum", Label: "Precipitation total", Unit: "mm", Aggregation: "daily sum", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: 0, MaximumThreshold: 500, ThresholdStep: 1, DefaultThreshold: 25},
	{ID: "precipitation_hours", Label: "Precipitation duration", Unit: "h", Aggregation: "daily total", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: 0, MaximumThreshold: 24, ThresholdStep: 0.5, DefaultThreshold: 6},
	{ID: "temperature_2m_mean", Label: "Mean 2 m temperature", Unit: "°C", Aggregation: "daily mean", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: -30, MaximumThreshold: 60, ThresholdStep: 0.5, DefaultThreshold: 30},
	{ID: "temperature_2m_max", Label: "Maximum 2 m temperature", Unit: "°C", Aggregation: "daily maximum", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: -30, MaximumThreshold: 70, ThresholdStep: 0.5, DefaultThreshold: 35},
	{ID: "temperature_2m_min", Label: "Minimum 2 m temperature", Unit: "°C", Aggregation: "daily minimum", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: -40, MaximumThreshold: 50, ThresholdStep: 0.5, DefaultThreshold: 28},
	{ID: "relative_humidity_2m_mean", Label: "Mean 2 m relative humidity", Unit: "%", Aggregation: "daily mean", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: 0, MaximumThreshold: 100, ThresholdStep: 1, DefaultThreshold: 80},
	{ID: "pressure_msl_mean", Label: "Mean sea-level pressure", Unit: "hPa", Aggregation: "daily mean", AvailableModels: []string{"era5", "ecmwf_ifs025"}, MinimumThreshold: 800, MaximumThreshold: 1100, ThresholdStep: 1, DefaultThreshold: 1010},
}

func fieldConfig(id string) (analysisField, bool) {
	for _, field := range analysisFields {
		if field.ID == id {
			return field, true
		}
	}
	return analysisField{}, false
}

type site struct {
	SiteID              string `json:"site_id"`
	Name                string `json:"name"`
	Kind                string `json:"site_kind"`
	Region              string `json:"coastal_sector"`
	LatSea              string `json:"lat_sea"`
	LonSea              string `json:"lon_sea"`
	CoordinateSourceURL string `json:"coordinate_source_url"`
	VerificationStatus  string `json:"verification_status"`
}

type modelSummary struct {
	Rows      int    `json:"rows"`
	FirstDate string `json:"first_date"`
	LastDate  string `json:"last_date"`
	Snapshots int    `json:"snapshots"`
}

type sourceSummary struct {
	Dataset   string                  `json:"dataset"`
	Revision  string                  `json:"revision"`
	License   string                  `json:"license"`
	Rows      int                     `json:"rows_after_exact_deduplication"`
	SiteCount int                     `json:"site_count"`
	Models    map[string]modelSummary `json:"models"`
	Fields    []string                `json:"fields"`
}

type store struct {
	dir     string
	sites   []site
	summary sourceSummary
	models  map[string][]record
}

type point struct {
	Date     string   `json:"date"`
	Value    *float64 `json:"value"`
	Snapshot string   `json:"snapshot"`
	Status   string   `json:"status"`
}

type bucket struct {
	Sum     float64 `json:"-"`
	Count   int     `json:"count"`
	Maximum float64 `json:"-"`
	Meets   int     `json:"meets"`
	Exceeds int     `json:"exceeds"`
}

func loadJSON(path string, destination any) error {
	file, err := os.Open(path)
	if err != nil {
		return err
	}
	defer file.Close()
	return json.NewDecoder(file).Decode(destination)
}

func (s *store) loadModel(model string) ([]record, error) {
	if rows, ok := s.models[model]; ok {
		return rows, nil
	}
	file, err := os.Open(filepath.Join(s.dir, model+".json.gz"))
	if err != nil {
		return nil, err
	}
	defer file.Close()
	reader, err := gzip.NewReader(file)
	if err != nil {
		return nil, err
	}
	defer reader.Close()
	var rows []record
	if err := json.NewDecoder(reader).Decode(&rows); err != nil {
		return nil, err
	}
	s.models[model] = rows
	return rows, nil
}

func newStore(dir string) (*store, error) {
	s := &store{dir: dir, models: make(map[string][]record)}
	if err := loadJSON(filepath.Join(dir, "sites.json"), &s.sites); err != nil {
		return nil, err
	}
	if err := loadJSON(filepath.Join(dir, "source-summary.json"), &s.summary); err != nil {
		return nil, err
	}
	return s, nil
}

func asFinite(value *float64) (float64, bool) {
	if value == nil || math.IsNaN(*value) || math.IsInf(*value, 0) {
		return 0, false
	}
	return *value, true
}

func valueFor(row record, field string) *float64 {
	switch field {
	case "wave_height_max":
		return row.WaveHeightMax
	case "wave_period_max":
		return row.WavePeriodMax
	case "wind_speed_10m_max":
		return row.WindSpeed10mMax
	case "wind_speed_10m_mean":
		return row.WindSpeed10mMean
	case "precipitation_sum":
		return row.PrecipitationSum
	case "precipitation_hours":
		return row.PrecipitationHours
	case "temperature_2m_mean":
		return row.Temperature2mMean
	case "temperature_2m_max":
		return row.Temperature2mMax
	case "temperature_2m_min":
		return row.Temperature2mMin
	case "relative_humidity_2m_mean":
		return row.RelativeHumidity2mMean
	case "pressure_msl_mean":
		return row.PressureMslMean
	default:
		return nil
	}
}

func classify(value *float64, threshold float64) string {
	if _, ok := asFinite(value); !ok {
		return "unknown"
	}
	if *value <= threshold {
		return "meets"
	}
	return "exceeds"
}

func season(month int) string {
	switch month {
	case 12, 1, 2:
		return "Northeast monsoon"
	case 3, 4:
		return "First inter-monsoon"
	case 5, 6, 7, 8, 9:
		return "Southwest monsoon"
	default:
		return "Second inter-monsoon"
	}
}

func parseInt(value string, fallback int) int {
	n, err := strconv.Atoi(value)
	if err != nil {
		return fallback
	}
	return n
}

func expectedDays(start, end int) int {
	first := time.Date(start, 1, 1, 0, 0, 0, 0, time.UTC)
	last := time.Date(end+1, 1, 1, 0, 0, 0, 0, time.UTC)
	return int(last.Sub(first).Hours() / 24)
}

func valueForSite(s *store, model, siteID, field string, start, end string, snapshot string) ([]record, error) {
	rows, err := s.loadModel(model)
	if err != nil {
		return nil, err
	}
	selected := make([]record, 0, 7000)
	for _, row := range rows {
		if row.SiteID == siteID && row.Date >= start && row.Date <= end && (!strings.HasPrefix(model, "ecmwf_") || row.Snapshot == snapshot) {
			selected = append(selected, row)
		}
	}
	return selected, nil
}

func filteredSnapshots(rows []record) []string {
	seen := make(map[string]bool)
	for _, row := range rows {
		seen[row.Snapshot] = true
	}
	result := make([]string, 0, len(seen))
	for snapshot := range seen {
		result = append(result, snapshot)
	}
	sort.Slice(result, func(i, j int) bool {
		_, errI := time.Parse("2006-01-02", result[i])
		_, errJ := time.Parse("2006-01-02", result[j])
		if (errI == nil) != (errJ == nil) {
			return errI != nil
		}
		return result[i] < result[j]
	})
	return result
}

func latestSnapshot(snapshots []string) string {
	latestDated := ""
	for _, snapshot := range snapshots {
		if _, err := time.Parse("2006-01-02", snapshot); err == nil && snapshot > latestDated {
			latestDated = snapshot
		}
	}
	if latestDated != "" {
		return latestDated
	}
	if len(snapshots) == 0 {
		return ""
	}
	return snapshots[len(snapshots)-1]
}

func cleanRate(count, total int) any {
	if total == 0 {
		return nil
	}
	return float64(count) / float64(total) * 100
}

func buildResponse(s *store, query url.Values) (map[string]any, error) {
	model := query.Get("model")
	if model == "" && query.Get("field") == "" {
		model = "era5_ocean"
	}
	if model != "" {
		if _, ok := s.summary.Models[model]; !ok {
			return nil, badRequestError("unsupported model: " + model)
		}
	}
	siteID := query.Get("site")
	if siteID == "" {
		siteID = "galle"
	}
	var selectedSite *site
	for i := range s.sites {
		if s.sites[i].SiteID == siteID {
			selectedSite = &s.sites[i]
			break
		}
	}
	if selectedSite == nil {
		return nil, badRequestError("unknown site: " + siteID)
	}
	field := query.Get("field")
	if field == "" {
		field = "wave_height_max"
	}
	fieldInfo, ok := fieldConfig(field)
	if !ok {
		return nil, badRequestError("unsupported analysis field: " + field)
	}
	if model == "" {
		model = fieldInfo.AvailableModels[0]
	}
	modelSupportsField := false
	for _, availableModel := range fieldInfo.AvailableModels {
		if model == availableModel {
			modelSupportsField = true
			break
		}
	}
	if !modelSupportsField {
		return nil, badRequestError(fmt.Sprintf("model %s does not publish field %s", model, field))
	}
	threshold := fieldInfo.DefaultThreshold
	if rawThreshold := query.Get("threshold"); rawThreshold != "" {
		parsed, err := strconv.ParseFloat(rawThreshold, 64)
		if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
			return nil, badRequestError("threshold must be a finite number")
		}
		threshold = parsed
	}
	if threshold < fieldInfo.MinimumThreshold || threshold > fieldInfo.MaximumThreshold {
		return nil, badRequestError(fmt.Sprintf("threshold for %s must be between %g and %g %s", field, fieldInfo.MinimumThreshold, fieldInfo.MaximumThreshold, fieldInfo.Unit))
	}
	startYear := parseInt(query.Get("start"), 2010)
	endYear := parseInt(query.Get("end"), 2026)
	startYear = max(2010, min(2026, startYear))
	endYear = max(startYear, min(2026, endYear))
	startDate := fmt.Sprintf("%04d-01-01", startYear)
	endDate := fmt.Sprintf("%04d-12-31", endYear)

	allRows, err := s.loadModel(model)
	if err != nil {
		return nil, err
	}
	var siteRows []record
	for _, row := range allRows {
		if row.SiteID == selectedSite.SiteID && row.Date >= startDate && row.Date <= endDate {
			siteRows = append(siteRows, row)
		}
	}
	activeSnapshot := ""
	activeSnapshots := []string{}
	if strings.HasPrefix(model, "ecmwf_") {
		activeSnapshots = filteredSnapshots(siteRows)
		if query.Get("snapshot") == "" || query.Get("snapshot") == "latest" {
			activeSnapshot = latestSnapshot(activeSnapshots)
		} else {
			activeSnapshot = query.Get("snapshot")
		}
	}
	rows := make([]record, 0, len(siteRows))
	for _, row := range siteRows {
		if !strings.HasPrefix(model, "ecmwf_") || row.Snapshot == activeSnapshot {
			rows = append(rows, row)
		}
	}
	points := make([]point, 0, len(rows))
	validValues := make([]float64, 0, len(rows))
	for _, row := range rows {
		value := valueFor(row, field)
		status := classify(value, threshold)
		if number, ok := asFinite(value); ok {
			validValues = append(validValues, number)
		}
		points = append(points, point{Date: row.Date, Value: value, Snapshot: row.Snapshot, Status: status})
	}
	sort.Float64s(validValues)
	validCount := len(validValues)
	meets, exceeds := 0, 0
	for _, point := range points {
		if point.Status == "meets" {
			meets++
		} else if point.Status == "exceeds" {
			exceeds++
		}
	}
	expected := expectedDays(startYear, endYear)
	if strings.HasPrefix(model, "ecmwf_") {
		expected = len(points)
	}
	unknown := max(0, expected-validCount)
	meanValue := mean(validValues)
	median := percentile(validValues, .5)
	p90 := percentile(validValues, .9)

	monthly := map[string]*bucket{}
	annual := map[string]*bucket{}
	seasonal := map[string]*bucket{}
	events := make([]map[string]any, 0)
	longestRun, currentRun := 0, 0
	var activeEvent map[string]any
	priorDate := ""
	for _, point := range points {
		date, err := time.Parse("2006-01-02", point.Date)
		if err != nil {
			continue
		}
		monthKey := point.Date[:7]
		yearKey := point.Date[:4]
		seasonKey := season(int(date.Month()))
		for key, target := range map[string]struct {
			key   string
			store map[string]*bucket
		}{
			"month": {monthKey, monthly}, "year": {yearKey, annual}, "season": {seasonKey, seasonal},
		} {
			_ = key
			if target.store[target.key] == nil {
				target.store[target.key] = &bucket{Maximum: math.Inf(-1)}
			}
		}
		value, valid := asFinite(point.Value)
		if valid {
			for _, entry := range []struct{ target *bucket }{{monthly[monthKey]}, {annual[yearKey]}, {seasonal[seasonKey]}} {
				entry.target.Count++
				entry.target.Sum += value
				entry.target.Maximum = math.Max(entry.target.Maximum, value)
				if value <= threshold {
					entry.target.Meets++
				} else {
					entry.target.Exceeds++
				}
			}
		}
		continuous := priorDate == "" || date.Sub(parseDate(priorDate)) == 24*time.Hour
		if point.Status == "meets" && valid && continuous {
			currentRun++
			longestRun = max(longestRun, currentRun)
		} else if point.Status == "meets" && valid {
			currentRun = 1
			longestRun = max(longestRun, currentRun)
		} else {
			currentRun = 0
		}
		if point.Status == "exceeds" && valid {
			if activeEvent == nil || date.Sub(parseDate(activeEvent["end"].(string))) != 24*time.Hour {
				if activeEvent != nil {
					events = append(events, activeEvent)
				}
				activeEvent = map[string]any{"start": point.Date, "end": point.Date, "days": 1, "peak": value}
			} else {
				activeEvent["end"] = point.Date
				activeEvent["days"] = activeEvent["days"].(int) + 1
				if value > activeEvent["peak"].(float64) {
					activeEvent["peak"] = value
				}
			}
		} else if activeEvent != nil {
			events = append(events, activeEvent)
			activeEvent = nil
		}
		priorDate = point.Date
	}
	if activeEvent != nil {
		events = append(events, activeEvent)
	}
	sort.Slice(events, func(i, j int) bool {
		if events[i]["days"].(int) == events[j]["days"].(int) {
			return events[i]["peak"].(float64) > events[j]["peak"].(float64)
		}
		return events[i]["days"].(int) > events[j]["days"].(int)
	})
	if len(events) > 24 {
		events = events[:24]
	}

	comparison := make([]map[string]any, 0, len(s.sites))
	for _, candidate := range s.sites {
		candidateRows, err := valueForSite(s, model, candidate.SiteID, field, startDate, endDate, activeSnapshot)
		if err != nil {
			return nil, err
		}
		candidateValues := make([]float64, 0, len(candidateRows))
		for _, row := range candidateRows {
			if number, ok := asFinite(valueFor(row, field)); ok {
				candidateValues = append(candidateValues, number)
			}
		}
		passing := 0
		for _, number := range candidateValues {
			if number <= threshold {
				passing++
			}
		}
		comparison = append(comparison, map[string]any{"site_id": candidate.SiteID, "name": candidate.Name, "region": candidate.Region, "kind": candidate.Kind, "valid_days": len(candidateValues), "compliance": cleanRate(passing, len(candidateValues)), "mean": mean(candidateValues)})
	}
	sort.SliceStable(comparison, func(i, j int) bool {
		a, aOK := comparison[i]["compliance"].(float64)
		b, bOK := comparison[j]["compliance"].(float64)
		if !aOK {
			return false
		}
		if !bOK {
			return true
		}
		return a < b
	})

	months := make([]map[string]any, 0, len(monthly))
	for _, key := range sortedKeys(monthly) {
		entry := monthly[key]
		months = append(months, map[string]any{"month": key, "mean": meanForBucket(entry), "maximum": maximumForBucket(entry), "count": entry.Count, "meets": entry.Meets, "exceeds": entry.Exceeds})
	}
	years := make([]map[string]any, 0, len(annual))
	for _, key := range sortedKeys(annual) {
		entry := annual[key]
		year, _ := strconv.Atoi(key)
		years = append(years, map[string]any{"year": year, "mean": meanForBucket(entry), "count": entry.Count, "meets": entry.Meets, "exceeds": entry.Exceeds})
	}
	seasonOrder := []string{"Northeast monsoon", "First inter-monsoon", "Southwest monsoon", "Second inter-monsoon"}
	seasons := make([]map[string]any, 0, 4)
	for _, name := range seasonOrder {
		entry := seasonal[name]
		if entry == nil {
			entry = &bucket{}
		}
		seasons = append(seasons, map[string]any{"season": name, "count": entry.Count, "meets": entry.Meets, "exceeds": entry.Exceeds, "compliance": cleanRate(entry.Meets, entry.Count)})
	}
	sensitivity := make([]map[string]any, 0, 13)
	for index := 0; index < 13; index++ {
		fraction := float64(index) / 12
		limit := fieldInfo.MinimumThreshold + fraction*(fieldInfo.MaximumThreshold-fieldInfo.MinimumThreshold)
		pass := 0
		for _, value := range validValues {
			if value <= limit {
				pass++
			}
		}
		sensitivity = append(sensitivity, map[string]any{"threshold": limit, "compliance": cleanRate(pass, len(validValues))})
	}
	comparisonModel, referenceModel := "ecmwf_wam", "era5_ocean"
	if fieldInfo.AvailableModels[0] == "era5" {
		comparisonModel, referenceModel = "ecmwf_ifs025", "era5"
	}
	comparisonRows, err := s.loadModel(comparisonModel)
	if err != nil {
		return nil, err
	}
	comparisonSnapshots := filteredSnapshots(comparisonRows)
	comparisonSnapshot := query.Get("comparisonSnapshot")
	if comparisonSnapshot == "" || comparisonSnapshot == "latest" {
		comparisonSnapshot = latestSnapshot(comparisonSnapshots)
	}
	paired, err := pairedStats(s, selectedSite.SiteID, startDate, endDate, comparisonSnapshot, field, threshold, referenceModel, comparisonModel)
	if err != nil {
		return nil, err
	}
	pairedSnapshots := activeSnapshots
	if !strings.HasPrefix(model, "ecmwf_") {
		pairedSnapshots = []string{}
	}
	activeModel := s.summary.Models[model]
	response := map[string]any{
		"site": selectedSite, "model": model, "field": field, "fieldInfo": fieldInfo, "analysisFields": analysisFields, "threshold": threshold, "start": startDate, "end": endDate,
		"snapshot": nilIfEmpty(activeSnapshot), "source": map[string]any{"dataset": s.summary.Dataset, "revision": s.summary.Revision, "license": s.summary.License, "rows_after_exact_deduplication": s.summary.Rows, "site_count": s.summary.SiteCount, "models": s.summary.Models, "fields": s.summary.Fields, "activeModel": activeModel},
		"metrics": map[string]any{
			"expected_days": expected, "valid_days": validCount, "meets_days": meets, "exceedance_days": exceeds, "unknown_days": unknown,
			"coverage": cleanRate(validCount, expected), "compliance": cleanRate(meets, validCount), "conservative_compliance": cleanRate(meets, expected), "optimistic_compliance": cleanRate(meets+unknown, expected),
			"mean": meanValue, "median": median, "p90": p90, "longest_compliant_run_days": longestRun,
		},
		"monthly": months, "annual": years, "seasonal": seasons, "comparison": comparison, "sensitivity": sensitivity, "pairedComparison": paired,
		"events": events, "fields": s.summary.Fields, "snapshots": pairedSnapshots, "comparisonSnapshots": comparisonSnapshots,
	}
	if raw := query.Get("export"); raw == "csv" {
		response["_rows"] = rows
		response["_field"] = field
	}
	return response, nil
}

func parseDate(value string) time.Time {
	date, _ := time.Parse("2006-01-02", value)
	return date
}

func sortedKeys[V any](values map[string]V) []string {
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	return keys
}

func mean(values []float64) any {
	if len(values) == 0 {
		return nil
	}
	total := 0.0
	for _, value := range values {
		total += value
	}
	return total / float64(len(values))
}

func percentile(values []float64, fraction float64) any {
	if len(values) == 0 {
		return nil
	}
	index := int(math.Floor(float64(len(values)-1) * fraction))
	return values[index]
}

func meanForBucket(value *bucket) any {
	if value.Count == 0 {
		return nil
	}
	return value.Sum / float64(value.Count)
}

func maximumForBucket(value *bucket) any {
	if value.Count == 0 {
		return nil
	}
	return value.Maximum
}

func nilIfEmpty(value string) any {
	if value == "" {
		return nil
	}
	return value
}

func pairedStats(s *store, siteID, start, end, snapshot, field string, threshold float64, referenceModel, forecastModel string) (map[string]any, error) {
	forecast, err := s.loadModel(forecastModel)
	if err != nil {
		return nil, err
	}
	reanalysis, err := s.loadModel(referenceModel)
	if err != nil {
		return nil, err
	}
	baseline := make(map[string]float64)
	for _, row := range reanalysis {
		if row.SiteID == siteID && row.Date >= start && row.Date <= end {
			if value, ok := asFinite(valueFor(row, field)); ok {
				baseline[row.Date] = value
			}
		}
	}
	x, y := make([]float64, 0), make([]float64, 0)
	first, last := "", ""
	for _, row := range forecast {
		if row.SiteID != siteID || row.Snapshot != snapshot || row.Date < start || row.Date > end {
			continue
		}
		f, fOK := asFinite(valueFor(row, field))
		r, rOK := baseline[row.Date]
		if !fOK || !rOK {
			continue
		}
		x, y = append(x, f), append(y, r)
		if first == "" {
			first = row.Date
		}
		last = row.Date
	}
	differences := make([]float64, len(x))
	absTotal, squareTotal := 0.0, 0.0
	agree := 0
	for i := range x {
		differences[i] = x[i] - y[i]
		absTotal += math.Abs(differences[i])
		squareTotal += differences[i] * differences[i]
		if (x[i] <= threshold) == (y[i] <= threshold) {
			agree++
		}
	}
	meanDiff, mae, rmse, correlation, agreement := any(nil), any(nil), any(nil), any(nil), any(nil)
	if len(x) > 0 {
		meanDiff = mean(differences)
		mae = absTotal / float64(len(x))
		rmse = math.Sqrt(squareTotal / float64(len(x)))
		agreement = float64(agree) / float64(len(x)) * 100
	}
	if len(x) > 1 {
		mx, my := mean(x).(float64), mean(y).(float64)
		cov, vx, vy := 0.0, 0.0, 0.0
		for i := range x {
			cov += (x[i] - mx) * (y[i] - my)
			vx += (x[i] - mx) * (x[i] - mx)
			vy += (y[i] - my) * (y[i] - my)
		}
		if vx > 0 && vy > 0 {
			correlation = cov / math.Sqrt(vx*vy)
		}
	}
	return map[string]any{"forecast_model": forecastModel, "reference_model": referenceModel, "snapshot": nilIfEmpty(snapshot), "matched_days": len(x), "first_date": nilIfEmpty(first), "last_date": nilIfEmpty(last), "mean_difference": meanDiff, "mean_absolute_difference": mae, "root_mean_square_difference": rmse, "correlation": correlation, "threshold_agreement": agreement}, nil
}

func csvResponse(w http.ResponseWriter, rows []record, field string, threshold float64, siteID, model string) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=\"harbourscope-%s-%s.csv\"", siteID, model))
	csvWriter := csv.NewWriter(w)
	_ = csvWriter.Write([]string{"date_local", "site_id", "model", "snapshot_id", field, "threshold", "status"})
	for _, row := range rows {
		value, ok := asFinite(valueFor(row, field))
		status, formatted := classify(valueFor(row, field), threshold), ""
		if ok {
			formatted = strconv.FormatFloat(value, 'f', -1, 64)
		}
		_ = csvWriter.Write([]string{row.Date, row.SiteID, row.Model, row.Snapshot, formatted, strconv.FormatFloat(threshold, 'f', -1, 64), status})
	}
	csvWriter.Flush()
}

func (s *store) handler(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	switch r.URL.Path {
	case "/healthz":
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"status":"ok","dataset":"`+s.summary.Dataset+`","revision":"`+s.summary.Revision+`"}`)
	case "/api/v1/sites":
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(s.sites)
	case "/api/v1/analysis":
		response, err := buildResponse(s, r.URL.Query())
		if err != nil {
			var requestErr badRequestError
			if errors.As(err, &requestErr) {
				http.Error(w, requestErr.Error(), http.StatusBadRequest)
				return
			}
			http.Error(w, "analysis data unavailable: "+err.Error(), http.StatusServiceUnavailable)
			return
		}
		if r.URL.Query().Get("export") == "csv" {
			rows, _ := response["_rows"].([]record)
			field, _ := response["_field"].(string)
			threshold, _ := response["threshold"].(float64)
			siteID, _ := response["site"].(*site)
			if siteID == nil {
				if value, ok := response["site"].(site); ok {
					siteID = &value
				}
			}
			model, _ := response["model"].(string)
			csvResponse(w, rows, field, threshold, siteID.SiteID, model)
			return
		}
		delete(response, "_rows")
		delete(response, "_field")
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(response)
	default:
		http.NotFound(w, r)
	}
}

func main() {
	dir := os.Getenv("HARBOURSCOPE_DATA_DIR")
	if dir == "" {
		dir = filepath.Join("..", "..", "data", "processed")
	}
	s, err := newStore(dir)
	if err != nil {
		fmt.Fprintln(os.Stderr, "cannot load processed source data:", err)
		os.Exit(1)
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/", s.handler)
	server := &http.Server{Addr: "127.0.0.1:" + port, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	fmt.Printf("HarbourScope API listening on http://127.0.0.1:%s (dataset revision %s)\n", port, s.summary.Revision)
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		fmt.Fprintln(os.Stderr, "API server stopped:", err)
		os.Exit(1)
	}
}

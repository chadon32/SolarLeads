import test from "node:test";
import assert from "node:assert/strict";
import { TEST_ROOF_ANALYSIS } from "./fixtures/test-data";
import { getRoofOutput } from "../src/lib/roof-output";
import { buildSolarMetrics } from "../src/lib/solar-metrics";
import { calculateSunlightQuality, buildSolarAdvisorInputFromAnalysis } from "../src/lib/solar-advisor";
import { normalizeRoofAnalysis, type RoofAnalysis } from "../src/lib/roof-analysis";

function fixture() {
  return structuredClone(TEST_ROOF_ANALYSIS) as RoofAnalysis;
}

test("position yields weight the already-converted total without assuming that all panels are equal", () => {
  const roof = fixture();
  roof.solarPanels.forEach((panel, i) => {
    panel.azimuthDeg = i < 5 ? 179 : (i % 2 ? 359 : 1);
    panel.yearlyEnergyDcKwh = i < 5 ? 900 : 300;
  });
  const rows = getRoofOutput(roof, 20, 7650);
  assert.equal(rows.length, 2);
  const byLabel = Object.fromEntries(rows.map(row => [row.label, row]));
  assert.deepEqual(byLabel.North, { label: "North", panels: 15, annualKwh: 3825, percent: 50 });
  assert.deepEqual(byLabel.South, { label: "South", panels: 5, annualKwh: 3825, percent: 50 });
});

test("changing the layout reconciles every kilowatt-hour, percent and selected location", () => {
  const roof = fixture();
  roof.solarPanels.forEach((panel, i) => {
    panel.azimuthDeg = i % 8 * 45;
    panel.pitchDeg = i === 0 ? 0 : 21;
    panel.yearlyEnergyDcKwh = 600 + i;
  });
  for (let count = 1; count <= roof.solarPanels.length; count++) {
    const annualKwh = Math.round(597.4 * count);
    const rows = getRoofOutput(roof, count, annualKwh);
    assert.equal(rows.reduce((sum, row) => sum + row.panels, 0), count);
    assert.equal(rows.reduce((sum, row) => sum + row.annualKwh, 0), annualKwh);
    assert.equal(rows.reduce((sum, row) => sum + row.percent, 0), 100);
    assert.deepEqual(rows.map(r => r.annualKwh), rows.map(r => r.annualKwh).sort((a, b) => b - a));
  }
  assert.equal(getRoofOutput(roof, 20, 10000).length, 9);
});

test("flat roofs are not north-facing, and unknown angles, missing yields or missing positions produce no chart", () => {
  const roof = fixture();
  roof.pitchDeg = 0;
  roof.primaryRoofAzimuth = 0;
  roof.solarPanels.forEach(panel => { panel.pitchDeg = 0; panel.azimuthDeg = 0; });
  assert.equal(buildSolarMetrics(roof).primaryOrientationLabel, "Flat");
  assert.deepEqual(getRoofOutput(roof, 20, 10501), [
    { label: "Flat", panels: 20, annualKwh: 10501, percent: 100 },
  ]);
  assert.deepEqual(getRoofOutput(roof, 21, 10501), []);
  assert.deepEqual(getRoofOutput(roof, 20, NaN), []);
  assert.deepEqual(getRoofOutput({ ...roof, source: "modeled" }, 20, 10501), []);
  const incomplete = normalizeRoofAnalysis({
    ...roof, annualSunlightHours: undefined,
    solarPanels: roof.solarPanels.map(panel => ({ ...panel, pitchDeg: undefined })),
  }, roof);
  assert.equal(incomplete.sunlightHoursEstimated, true);
  assert.deepEqual(getRoofOutput(incomplete, 20, 10501), []);
  const missing = fixture();
  missing.solarPanels[0].yearlyEnergyDcKwh = 0;
  assert.deepEqual(getRoofOutput(missing, 20, 10501), []);
});

test("a bright spot cannot overrule the saved median for a shaded roof face", () => {
  const roof = fixture();
  roof.roofSegments[0].medianSunHours = 1100;
  const saved = normalizeRoofAnalysis(roof, fixture());
  const input = buildSolarAdvisorInputFromAnalysis(saved, buildSolarMetrics(saved));
  const quality = calculateSunlightQuality(input);
  assert.equal(quality.label, "HIGH");
  assert.equal(quality.segments[0].quality, "limited");
  assert.equal(quality.segments[0].source, "Solar API");
  const assumed = calculateSunlightQuality({ ...input, sunlightHoursEstimated: true, roofSegments: fixture().roofSegments });
  assert.equal(assumed.source, "Estimated");
  assert.equal(assumed.segments[0].source, "Estimated");
  assert.match(assumed.summary, /assumed/);
});

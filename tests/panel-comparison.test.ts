import assert from "node:assert/strict";
import test from "node:test";
import { buildPanelScenarios, exampleHotModuleWatts, sortPanelScenarios } from "../src/lib/panel-comparison";
import { getPanelById, getPanelFit, SOLAR_PANELS } from "../src/lib/solarPanels";
import { STANDARD_PANEL_WATTS } from "../src/lib/solar-assumptions";
import type { RoofAnalysis } from "../src/lib/roof-analysis";
import { TEST_ROOF_ANALYSIS } from "./fixtures/test-data";

const analysis = TEST_ROOF_ANALYSIS as RoofAnalysis;
const setup = { analysis, monthlyBill: 75, panelCount: 5, batteryCost: 9000, inverterCostAdderPerWatt: 0.2 };

test("every module can be priced for a small array with storage and inverter included exactly once", () => {
  const rows = buildPanelScenarios(setup);
  assert.equal(rows.length, SOLAR_PANELS.length);
  for (const { panel, estimate: e } of rows) {
    assert.equal(e.panelCount, 5);
    assert.ok(e.maxPanelCount > 5);
    assert.equal(e.installedCost, Math.round(5 * panel.watts * (panel.installedCostPerWatt + 0.2)) + 9000);
    assert.equal(e.twentyYearCashCosts.totalSavings, e.annualSavings * 20 - e.netCostAfterCredit);
    assert.equal(e.paybackYears, Math.round(e.netCostAfterCredit / e.annualSavings * 10) / 10);
  }
});

test("the comparison prices only the modules that fit and charges nothing for an empty roof", () => {
  const rows = buildPanelScenarios({ ...setup, panelCount: 20 });
  assert.ok(rows.some(row => row.estimate.panelCount < 20));
  assert.ok(rows.some(row => row.estimate.panelCount === 20));
  for (const { panel, estimate: e } of rows) {
    assert.equal(e.panelCount, Math.min(e.maxPanelCount, 20));
    assert.equal(e.installedCost, Math.round(e.panelCount * panel.watts * (panel.installedCostPerWatt + 0.2)) + 9000);
  }
  const empty = { ...analysis, solarPanels: [], solarPanelConfigs: [], panelCount: 0, acceptedPanelCount: 0 };
  for (const { estimate } of buildPanelScenarios({ ...setup, analysis: empty })) {
    assert.equal(estimate.panelCount, 0);
    assert.equal(estimate.installedCost, 0);
    assert.equal(estimate.annualSavings, 0);
  }
});

test("numeric catalog sorting is stable, reversible and never ranks unavailable payback first", () => {
  const rows = buildPanelScenarios(setup);
  const original = rows.map(row => row.panel.id);
  const zero = buildPanelScenarios({ ...setup, monthlyBill: 1 })[0];
  assert.equal(zero.estimate.paybackYears, 0);
  for (const descending of [false, true]) {
    const watts = sortPanelScenarios(rows, "watts", descending).map(row => row.panel.watts);
    assert.deepEqual(watts, rows.map(row => row.panel.watts).sort((a, b) => descending ? b - a : a - b));
    assert.equal(sortPanelScenarios([zero, ...rows], "paybackYears", descending).at(-1), zero);
  }
  assert.deepEqual(rows.map(row => row.panel.id), original);
});

test("cell temperature example is not deducted again and invalid provider watts cannot inflate output", () => {
  const panel = getPanelById();
  assert.equal(exampleHotModuleWatts(panel), 359);
  const acFor = (watts: number) => getPanelFit(panel, {
    roofData: { ...analysis, panelCapacityWatts: watts },
    selectedPanelCount: 5,
  }).annualKwh;
  assert.ok(acFor(STANDARD_PANEL_WATTS) > 0);
  for (const watts of [0, -1, NaN, Infinity]) assert.equal(acFor(watts), acFor(STANDARD_PANEL_WATTS));
});

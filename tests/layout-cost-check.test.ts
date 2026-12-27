import assert from "node:assert/strict";
import test from "node:test";
import { buildActiveSolarEstimate } from "../src/lib/active-solar-estimate";
import { checkLayoutCosts, layoutCounts } from "../src/lib/layout-cost-check";
import type { RoofAnalysis } from "../src/lib/roof-analysis";
import { getPanelById, SOLAR_PANELS } from "../src/lib/solarPanels";
import { TEST_ROOF_ANALYSIS } from "./fixtures/test-data";

const analysis = TEST_ROOF_ANALYSIS as RoofAnalysis;
const input = { analysis, selectedPanel: getPanelById(), monthlyBill: 75 };
const signal = new AbortController().signal;

test("a smaller array can recover more than a full roof when bill savings are capped", async () => {
  const result = await checkLayoutCosts(input, signal);
  assert.deepEqual(result, {
    checked: 12, sampled: false,
    best: { panels: 13, cash: 11544, annualSavings: 716, net: 2776 },
    full: { panels: 19, cash: 16872, annualSavings: 732, net: -2232 },
  });
});

test("cash comparisons return a loss rather than suggesting guaranteed savings", async () => {
  const result = await checkLayoutCosts({ ...input, monthlyBill: 14 }, signal);
  assert.equal(result?.best.net, -7104);
  assert.equal(result?.best.annualSavings, 0);
  assert.equal((await checkLayoutCosts({ ...input, batteryCost: 12_000 }, signal))?.best.net, -9224);
});

test("all six selected modules share exact layout production and cash results with the active estimate", async () => {
  for (const selectedPanel of SOLAR_PANELS) {
    const scenario = { ...input, inverterCostAdderPerWatt: 0.15, selectedPanel, batteryCost: 8_000 };
    const result = await checkLayoutCosts(scenario, signal);
    assert.ok(result);
    for (const selectedPanelCount of layoutCounts(result.full.panels)) {
      const active = buildActiveSolarEstimate({ ...scenario, selectedPanelCount });
      assert.equal(active.panelCount, selectedPanelCount);
      assert.equal(active.baseMetrics.annualKwh, active.annualKwh);
      assert.equal(active.baseMetrics.co2OffsetLbs, Math.round(active.annualKwh / 1000 * 390 * 2.205));
      assert.ok(result.best.net >= active.twentyYearCashCosts.totalSavings);
      if (selectedPanelCount === result.best.panels) {
        assert.equal(result.best.cash, active.netCostAfterCredit);
        assert.equal(result.best.net, active.twentyYearCashCosts.totalSavings);
      }
    }
  }
});

test("no result for incomplete, canceled or unusable estimates; large roofs stay bounded", async () => {
  assert.equal(await checkLayoutCosts(input, AbortSignal.abort()), null);
  assert.equal(await checkLayoutCosts({ ...input, monthlyBill: 0 }, signal), null);
  assert.equal(await checkLayoutCosts({ ...input, analysis: { ...analysis, validSite: false } }, signal), null);
  assert.equal(await checkLayoutCosts({ ...input, analysis: {
    ...analysis, solarPanels: analysis.solarPanels.map(panel => ({ ...panel, yearlyEnergyDcKwh: 0 })),
  } }, signal), null);
  assert.deepEqual(layoutCounts(7), []);
  assert.deepEqual(layoutCounts(8), [8]);
  const counts = layoutCounts(2000);
  assert.equal(counts.length, 65);
  assert.equal(counts[0], 8);
  assert.equal(counts.at(-1), 2000);
  assert.equal(new Set(counts).size, counts.length);
});

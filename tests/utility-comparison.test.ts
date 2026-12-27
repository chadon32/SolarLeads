import test from "node:test";
import assert from "node:assert/strict";
import { estimateAnnualSolarSavings, solarBillBreakdown } from "../src/lib/solar-savings";
import { compareUtilityPlan, DEFAULT_UTILITY_INPUTS } from "../src/lib/utility-comparison";
import { estimateAnnualAcKwh } from "../src/lib/solar-production";

test("default utility comparison reconciles both kWh and dollars with the estimate", () => {
  for (const monthlyBill of [14, 15, 50, 200, 399, 5000]) {
    for (const annualKwh of [0, 1, 7, 4000, 11492, 29800, 60000]) {
      const base = solarBillBreakdown({ monthlyBill, annualKwh });
      const { result } = compareUtilityPlan(DEFAULT_UTILITY_INPUTS, annualKwh, monthlyBill);
      assert.ok(result);
      assert.equal(result.exportedKwh + result.directKwh, annualKwh);
      assert.equal(result.exportSavings + result.directSavings, base.annualSavings);
      assert.equal(result.annualSavings, estimateAnnualSolarSavings({ monthlyBill, annualKwh }));
      assert.equal(result.remainingBill, monthlyBill - Math.round(base.annualSavings / 12));
      assert.ok(result.remainingBill >= 14);
    }
  }
});

test("a custom price is in cents, the fee is in dollars, and a zero export credit is meaningful", () => {
  const { result } = compareUtilityPlan({ retail: "20", exportRate: "0", fixed: "15", directPercent: 50 }, 12000, 215);
  assert.deepEqual(result, {
    usageKwh: 12000, annualSavings: 1200, remainingBill: 115, directKwh: 6000, exportedKwh: 6000,
    directSavings: 1200, exportSavings: 0, capped: false,
  });
});

test("a large array cannot offset the fixed fee or use more energy than the household needs", () => {
  const { result } = compareUtilityPlan({ retail: "20", exportRate: "10", fixed: "25", directPercent: 100 }, 14000, 125);
  assert.equal(result?.directKwh, 6000);
  assert.equal(result?.exportedKwh, 8000);
  assert.equal(result?.annualSavings, 1200);
  assert.equal(result?.remainingBill, 25);
  assert.equal(result?.capped, true);
});

test("invalid rates, missing values and a fee above the monthly bill don't return stale results", () => {
  for (const [key, values] of Object.entries({
    retail: ["0", "201", "-1", "1e2", "", "15.5555", "NaN"],
    exportRate: ["-10", "2,5", "$1", "5%", "201", ""],
    fixed: ["200.01", "1.005", "-1", ""],
    directPercent: [-1, 105, NaN],
  })) {
    for (const value of values) {
      const comparison = compareUtilityPlan({ ...DEFAULT_UTILITY_INPUTS, [key]: value }, 9000, 200);
      assert.equal(comparison.result, null);
      assert.deepEqual(Object.keys(comparison.errors), [key]);
    }
  }
});

test("nonphysical DC yields cannot produce invalid output", () => {
  for (const dc of [NaN, -1, 0, Infinity, Number.MAX_VALUE]) assert.equal(estimateAnnualAcKwh(dc), 0);
});

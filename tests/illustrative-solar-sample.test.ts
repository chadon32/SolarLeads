import assert from "node:assert/strict";
import test from "node:test";
import { SAMPLE_ROOF, sampleRoofEstimate } from "../src/lib/illustrative-solar-sample";
import { STANDARD_PANEL_WATTS } from "../src/lib/solar-assumptions";
import { estimateAnnualAcKwh } from "../src/lib/solar-production";
import { compareUtilityPlan, DEFAULT_UTILITY_INPUTS } from "../src/lib/utility-comparison";

test("all demo sizes and bills use the same AC, credits and rounding as the utility comparison", () => {
  for (const bill of SAMPLE_ROOF.bills) {
    for (let count = SAMPLE_ROOF.min; count <= SAMPLE_ROOF.max; count++) {
      const sample = sampleRoofEstimate(count, bill);
      const production = estimateAnnualAcKwh(count * SAMPLE_ROOF.dcKwhPerPanel);
      const { result } = compareUtilityPlan(DEFAULT_UTILITY_INPUTS, production, bill);
      assert.ok(result);
      assert.equal(sample.systemKw, count * STANDARD_PANEL_WATTS / 1000);
      assert.equal(sample.annualKwh, production);
      assert.equal(sample.annualSavings, result.annualSavings);
      assert.equal(sample.afterBill, result.remainingBill);
      assert.equal(sample.capped, result.capped);
    }
  }
});

test("more panels cannot erase the fixed part of the example bill", () => {
  const large = sampleRoofEstimate(24, 75);
  assert.equal(large.afterBill, 14);
  assert.equal(large.annualSavings, 732);
  assert.equal(large.capped, true);
  assert.equal(sampleRoofEstimate(16, 75).afterBill, large.afterBill);
  assert.equal(sampleRoofEstimate(8, 75).capped, false);
});

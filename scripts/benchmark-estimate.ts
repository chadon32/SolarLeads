import { performance } from "node:perf_hooks";
import { buildActiveSolarEstimate } from "../src/lib/active-solar-estimate";
import { getPanelById } from "../src/lib/solarPanels";
import type { RoofAnalysis } from "../src/lib/roof-analysis";
import { TEST_ROOF_ANALYSIS } from "../tests/fixtures/test-data";

const analysis = TEST_ROOF_ANALYSIS as RoofAnalysis;
const selectedPanel = getPanelById();
function estimate(i: number) {
  return buildActiveSolarEstimate({
    analysis, selectedPanel, monthlyBill: 100 + i % 12, selectedPanelCount: 1 + i % 19,
  });
}

// Warm interactive recalculation on a stable roof, not a network or first-paint benchmark.
for (let i = 0; i < 500; i++) estimate(i);
const durations: number[] = [];
let checksum = 0;
for (let sample = 0; sample < 9; sample++) {
  const start = performance.now();
  for (let i = 0; i < 1000; i++) checksum += estimate(i).twentyYearCashCosts.totalSavings;
  durations.push(Math.round((performance.now() - start) * 10) / 10);
}
console.log({ msPer1000: durations, median: durations.toSorted((a, b) => a - b)[4], checksum });

import { buildActiveSolarEstimate } from "@/lib/active-solar-estimate";
import { PRACTICAL_PANEL_FLOOR } from "@/lib/solar-metrics";
import { getPanelCapacity } from "@/lib/solarPanels";

export type LayoutInputs = Omit<Parameters<typeof buildActiveSolarEstimate>[0], "selectedPanelCount">;

type LayoutCost = {
  panels: number;
  cash: number;
  annualSavings: number;
  net: number;
};

/** Check every count for typical homes; bound the work on very large properties. */
export function layoutCounts(max: number) {
  if (!Number.isSafeInteger(max) || max < PRACTICAL_PANEL_FLOOR) return [];
  const span = max - PRACTICAL_PANEL_FLOOR;
  const intervals = Math.min(span, 64);
  if (!intervals) return [max];
  return Array.from({ length: intervals + 1 }, (_, i) =>
    PRACTICAL_PANEL_FLOOR + Math.round(span * i / intervals)
  );
}

export async function checkLayoutCosts(input: LayoutInputs, signal: AbortSignal) {
  if (!input.analysis.validSite || !input.monthlyBill || !Number.isFinite(input.monthlyBill) || input.monthlyBill <= 0) {
    return null;
  }
  const max = getPanelCapacity(input.selectedPanel, { roofData: input.analysis });
  const counts = layoutCounts(max);
  let best: LayoutCost | null = null;
  let full: LayoutCost | null = null;
  let start = performance.now();
  for (const count of counts) {
    if (signal.aborted) return null;
    const estimate = buildActiveSolarEstimate({ ...input, selectedPanelCount: count });
    if (estimate.panelCount !== count || estimate.annualKwh <= 0 || !Number.isFinite(estimate.twentyYearCashCosts.totalSavings)) {
      return null;
    }
    const scenario = {
      panels: count,
      cash: estimate.netCostAfterCredit,
      annualSavings: estimate.annualSavings,
      net: estimate.twentyYearCashCosts.totalSavings,
    };
    // Counts are ascending, so equal net values keep the less expensive layout.
    if (!best || scenario.net > best.net) best = scenario;
    if (count === max) full = scenario;
    if (performance.now() - start >= 8 && count !== max) {
      await new Promise<void>((resume) => setTimeout(resume, 0));
      start = performance.now();
    }
  }
  return best && full ? { best, full, checked: counts.length, sampled: counts.length < max - PRACTICAL_PANEL_FLOOR + 1 } : null;
}

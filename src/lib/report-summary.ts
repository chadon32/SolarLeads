import { nonNegativeNumberOrNull } from "@/lib/dashboard-data";
import { calculateTwentyYearSolarCosts } from "@/lib/financial-model";
import { readEstimateBasis } from "@/lib/report-snapshot";

export type SavedSummarySnapshot = {
  panelCount?: unknown;
  metrics?: Partial<Record<"annualKwh" | "annualSavings" | "monthlySavings" | "systemKw" | "panelCount" | "paybackYears" | "coveragePct", unknown>> | null;
  monthlyBill?: unknown;
  estimateBasis?: unknown;
};

type SavedReportValues = {
  annual_energy_kwh?: number | null;
  annual_savings?: number | null;
  estimated_savings?: number | null;
  system_size_kw?: number | null;
  panel_count?: number | null;
  roi_years?: number | null;
  energy_offset_pct?: number | null;
};

/** Missing stored metrics are unknown, not zero or a new generic estimate. */
export function buildSavedReportSummary(
  lead: SavedReportValues,
  snapshot: SavedSummarySnapshot | null
) {
  const selectedCount = panelNumber(snapshot?.panelCount);
  const metricCount = panelNumber(snapshot?.metrics?.panelCount);
  // A stale metric block for a different layout is not evidence about the selected array.
  const metrics = selectedCount !== null && metricCount !== null && selectedCount !== metricCount ? null : snapshot?.metrics;
  const annualSavings = firstKnown(metrics?.annualSavings, lead.annual_savings, lead.estimated_savings);
  return {
    annualKwh: firstKnown(metrics?.annualKwh, lead.annual_energy_kwh),
    annualSavings,
    systemSizeKw: firstKnown(metrics?.systemKw, lead.system_size_kw),
    panelCount: selectedCount ?? metricCount ?? panelNumber(lead.panel_count),
    roiYears: annualSavings === 0 ? null : firstKnown(metrics?.paybackYears, lead.roi_years),
    energyOffset: firstKnown(metrics?.coveragePct, lead.energy_offset_pct),
  };
}

function panelNumber(value: unknown) {
  const n = nonNegativeNumberOrNull(value);
  return n !== null && Number.isSafeInteger(n) ? n : null;
}

/** Historical reports without stored assumptions must not inherit today's rates. */
export function savedEstimateDetails(snapshot: SavedSummarySnapshot | null) {
  const basis = readEstimateBasis(snapshot?.estimateBasis);
  const bill = nonNegativeNumberOrNull(snapshot?.monthlyBill);
  const { annualSavings, annualKwh } = buildSavedReportSummary({}, snapshot);
  if (!basis || !bill || annualSavings === null || annualKwh === null) return null;
  const monthlySavings = nonNegativeNumberOrNull(snapshot?.metrics?.monthlySavings) ?? Math.round(annualSavings / 12);
  const remaining = Math.max(0, bill - monthlySavings);
  const rates = `$${basis.retail.toFixed(3)}/kWh retail, $${basis.exportRate.toFixed(5)}/kWh exported and $${basis.fixed}/mo fixed`;
  const consumption = `Up to ${Math.round(basis.directShare * 100)}% used directly at home`;
  const conversion = `${Math.round(basis.acFactor * 100)}% of modeled DC output counted as usable AC electricity`;
  const price = `$${basis.installedCostPerWatt.toFixed(2)}/W installed` +
    (basis.batteryCost ? ` plus ${formatSavedReportValue(basis.batteryCost, "money")} for storage` : "");
  const escalation = `${Number((basis.utilityEscalation * 100).toFixed(2))}%`;
  const { totalSavings: breakEvenPrice } = calculateTwentyYearSolarCosts({
    annualSavings,
    monthlyBill: bill,
    utilityEscalationRate: basis.utilityEscalation,
    totalSolarPayments: 0,
  });
  const quoteCheck = breakEvenPrice > 0
    ? `At ${formatSavedReportValue(breakEvenPrice, "money")} in net cash costs, 20 years of bill savings would just cover the purchase. A higher price would cost more than staying on utility power.`
    : "No positive cash price breaks even on bill savings alone. Check your usage and utility plan before pricing a system.";
  return { bill, annualKwh, remaining, rates, consumption, conversion, price, marketDate: basis.marketDate,
    escalation, breakEvenPrice, quoteCheck };
}

export function formatSavedReportValue(
  value: number | null,
  unit: "money" | "kw" | "panels" | "years" | "percent"
) {
  if (value === null || !Number.isFinite(value) || value < 0 || (unit === "years" && value === 0)) {
    return "Unavailable";
  }
  if (unit === "money") {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
  }
  const digits = unit === "kw" || unit === "years" ? 1 : 0;
  const formatted = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(value);
  const suffix = { kw: " kW", panels: "", years: " yrs", percent: "%" };
  return `${formatted}${suffix[unit]}`;
}

function firstKnown(...values: unknown[]) {
  for (const value of values) {
    const parsed = nonNegativeNumberOrNull(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

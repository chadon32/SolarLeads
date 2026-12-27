import { buildActiveSolarEstimate, type ActiveSolarEstimate } from "@/lib/active-solar-estimate";
import type { RoofAnalysis } from "@/lib/roof-analysis";
import { SOLAR_PANELS, type SolarPanel } from "@/lib/solarPanels";

export type PanelComparisonInput = {
  analysis: RoofAnalysis;
  batteryCost: number;
  inverterCostAdderPerWatt: number;
  monthlyBill: number;
  panelCount: number;
};

export type PanelScenario = { panel: SolarPanel; estimate: ActiveSolarEstimate };

export function buildPanelScenarios({ panelCount, ...setup }: PanelComparisonInput): PanelScenario[] {
  return SOLAR_PANELS.map(panel => ({
    panel,
    estimate: buildActiveSolarEstimate({
      ...setup,
      selectedPanel: panel,
      selectedPanelCount: panelCount,
    }),
  }));
}

// Illustrative PVWatts temperature term at equal irradiance, not a second annual derate.
export function exampleHotModuleWatts(panel: SolarPanel) {
  return Math.round(panel.watts * (1 + (55 - 25) * panel.tempCoefficient / 100));
}

export const PANEL_COLUMNS = {
  brand: "Module",
  watts: "Watts",
  efficiency: "Efficiency",
  productWarranty: "Warranty",
  heat: "At 55 C",
  count: "Panels",
  annualKwh: "AC kWh/yr",
  installedCost: "Installed",
  paybackYears: "Payback",
  net: "20-year net",
};

export type PanelSortKey = keyof typeof PANEL_COLUMNS;

export function panelValue({ panel, estimate }: PanelScenario, key: PanelSortKey) {
  switch (key) {
    case "brand": return panel.brand + " " + panel.model;
    case "watts": return panel.watts;
    case "efficiency": return panel.efficiency;
    case "productWarranty": return panel.warranty_years;
    case "heat": return exampleHotModuleWatts(panel);
    case "count": return estimate.panelCount;
    case "annualKwh": return estimate.annualKwh;
    case "installedCost": return estimate.installedCost;
    case "paybackYears": return estimate.paybackYears || null;
    case "net": return estimate.twentyYearCashCosts.totalSavings;
  }
}

export function sortPanelScenarios(rows: PanelScenario[], key: PanelSortKey, descending: boolean) {
  return [...rows].sort((a, b) => {
    const unavailable = Number(!a.estimate.panelCount) - Number(!b.estimate.panelCount);
    if (unavailable) return unavailable;
    const left = panelValue(a, key);
    const right = panelValue(b, key);
    if (left == null || right == null) return Number(left == null) - Number(right == null);
    const difference = typeof left === "string"
      ? left.localeCompare(String(right))
      : left - Number(right);
    return difference * (descending ? -1 : 1);
  });
}

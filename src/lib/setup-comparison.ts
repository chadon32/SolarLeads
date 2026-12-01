import type { InverterType } from "./solarPanels";

export type SetupControls = {
  panelId: string; inverterType: InverterType; batteryId: string | null;
  monthlyBill: number; panelCount: number;
};
export type EstimateSnapshot = SetupControls & {
  module: string; inverter: string; battery: string;
  systemKw: number; installedCost: number; annualSavings: number;
};

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 0,
});

const measures: [string, (s: EstimateSnapshot) => string][] = [
  ["Panel layout", s => `${s.panelCount} panels / ${s.systemKw.toFixed(1)} kW`],
  ["Panel model", s => s.module],
  ["Inverter", s => s.inverter],
  ["Battery", s => s.battery],
  ["Monthly bill", s => dollars.format(s.monthlyBill)],
  ["Installed cost before incentives", s => dollars.format(s.installedCost)],
  ["First-year bill savings", s => dollars.format(s.annualSavings)],
];

export function compareSetups(baseline: EstimateSnapshot, current: EstimateSnapshot) {
  const rows = measures.map(([label, show]) => ({ label, baseline: show(baseline), current: show(current) }));
  const canSwap = baseline.monthlyBill !== current.monthlyBill || baseline.panelCount !== current.panelCount ||
    baseline.panelId !== current.panelId || baseline.inverterType !== current.inverterType || baseline.batteryId !== current.batteryId;
  const delta = Math.round(current.annualSavings) - Math.round(baseline.annualSavings);
  const summary = !canSwap && rows.every(row => row.baseline === row.current) ? "Current setup matches your baseline."
    : !delta ? "The setup changed. Estimated first-year bill savings are unchanged."
    : `With the current setup, estimated first-year bill savings are ${dollars.format(Math.abs(delta))} ${delta > 0 ? "higher" : "lower"}.`;
  // Only the same labeled values shown in the table belong in a household download.
  const text = [
    "SolarTelligence | Two setups for the same roof", summary, "",
    ...rows.map(row => row.label + "\n  Pinned baseline: " + row.baseline + "\n  Current setup: " + row.current),
    "", "Preliminary estimates, not installer quotes or guaranteed savings. Confirm equipment, pricing and production with an installer.",
  ].join("\n\n");
  return { rows, canSwap, summary, text };
}

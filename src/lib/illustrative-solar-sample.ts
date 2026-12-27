import { STANDARD_PANEL_WATTS } from "@/lib/solar-assumptions";
import { estimateAnnualAcKwh } from "@/lib/solar-production";
import { solarBillBreakdown } from "@/lib/solar-savings";

// Deliberately fictional. Never seed this demo from an address, saved estimate or utility bill.
export const SAMPLE_ROOF = {
  min: 8, max: 24, start: 16,
  bills: [75, 150, 250],
  dcKwhPerPanel: 700,
} as const;

export function sampleRoofEstimate(count: number, bill: number) {
  const annualKwh = estimateAnnualAcKwh(count * SAMPLE_ROOF.dcKwhPerPanel);
  const breakdown = solarBillBreakdown({ annualKwh, monthlyBill: bill });
  return {
    annualKwh,
    systemKw: count * STANDARD_PANEL_WATTS / 1000,
    annualSavings: breakdown.annualSavings,
    afterBill: bill - Math.round(breakdown.annualSavings / 12),
    capped: breakdown.capped,
  };
}

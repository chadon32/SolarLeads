import {
  ARIZONA_AVG_RATE_PER_KWH,
  ARIZONA_EXPORT_CREDIT_PER_KWH,
  ARIZONA_FIXED_MONTHLY_CHARGE,
  SOLAR_SELF_CONSUMPTION_SHARE,
} from "@/lib/solar-assumptions";

type SavingsInput = {
  annualKwh: number | null | undefined;
  monthlyBill?: number | null;
};

export const STANDARD_BILL_ASSUMPTIONS = {
  retail: ARIZONA_AVG_RATE_PER_KWH,
  exportRate: ARIZONA_EXPORT_CREDIT_PER_KWH,
  fixed: ARIZONA_FIXED_MONTHLY_CHARGE,
  directShare: SOLAR_SELF_CONSUMPTION_SHARE,
};

/** Usable AC kWh in, annual dollars out. Apply the cap before rounding. */
export function solarBillBreakdown(
  { annualKwh, monthlyBill }: SavingsInput,
  plan = STANDARD_BILL_ASSUMPTIONS
) {
  const production = Number.isFinite(annualKwh) ? Math.max(0, Number(annualKwh)) : 0;
  const bill = Number(monthlyBill);
  const hasBill = Number.isFinite(bill) && bill > 0;
  const offsettableAnnual = hasBill ? Math.max(0, (bill - plan.fixed) * 12) : Infinity;
  const usageKwh = offsettableAnnual / plan.retail;
  const directKwh = Math.min(production * plan.directShare, usageKwh);
  const exportedKwh = production - directKwh;
  const directValue = Math.min(offsettableAnnual, directKwh * plan.retail);
  const exportValue = exportedKwh * plan.exportRate;
  const credit = Math.min(exportValue, Math.max(0, offsettableAnnual - directValue));
  const annualSavings = Math.round(directValue + credit);

  return {
    annualSavings,
    usageKwh: hasBill ? Math.round(usageKwh) : null,
    directKwh: Math.round(directKwh),
    exportedKwh: Math.round(production) - Math.round(directKwh),
    directSavings: Math.round(directValue),
    exportSavings: annualSavings - Math.round(directValue),
    capped: exportValue - credit > 0.005,
  };
}

export function estimateAnnualSolarSavings(input: SavingsInput) {
  return solarBillBreakdown(input).annualSavings;
}

import { solarBillBreakdown, STANDARD_BILL_ASSUMPTIONS } from "@/lib/solar-savings";

export const DEFAULT_UTILITY_INPUTS = {
  retail: String(Number((STANDARD_BILL_ASSUMPTIONS.retail * 100).toFixed(3))),
  exportRate: String(Number((STANDARD_BILL_ASSUMPTIONS.exportRate * 100).toFixed(3))),
  fixed: String(STANDARD_BILL_ASSUMPTIONS.fixed),
  directPercent: Math.round(STANDARD_BILL_ASSUMPTIONS.directShare * 100),
};

export type UtilityInputs = typeof DEFAULT_UTILITY_INPUTS;
type PlanErrors = Partial<Record<keyof UtilityInputs, string>>;

function decimal(text: string, cents = false) {
  const pattern = cents ? /^\d{1,4}(?:\.\d{1,2})?$/ : /^\d{1,3}(?:\.\d{1,3})?$/;
  return pattern.test(text.trim()) ? Number(text.trim()) : NaN;
}

/** A private what-if, not a change to the tariff used by the saved report. */
export function compareUtilityPlan(input: UtilityInputs, annualKwh: number, monthlyBill: number) {
  const retail = decimal(input.retail);
  const exportRate = decimal(input.exportRate);
  const fixed = decimal(input.fixed, true);
  const errors: PlanErrors = {};
  if (!(retail > 0 && retail <= 200)) errors.retail = "Enter a price above 0 and up to 200 cents (up to 3 decimals).";
  if (!(exportRate >= 0 && exportRate <= 200)) errors.exportRate = "Enter 0 to 200 cents (up to 3 decimals).";
  if (!(fixed >= 0 && fixed <= monthlyBill)) errors.fixed = "Enter a fee from $0 to your monthly bill (up to 2 decimals).";
  if (!(input.directPercent >= 0 && input.directPercent <= 100)) errors.directPercent = "Use 0 to 100%.";
  if (Object.keys(errors).length) return { errors, result: null };
  const breakdown = solarBillBreakdown({ annualKwh, monthlyBill }, {
    retail: retail / 100, exportRate: exportRate / 100, fixed, directShare: input.directPercent / 100,
  });
  return { errors, result: { ...breakdown, remainingBill: Math.max(fixed, monthlyBill - Math.round(breakdown.annualSavings / 12)) } };
}

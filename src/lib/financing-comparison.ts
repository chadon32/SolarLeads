import { calculateTwentyYearSolarCosts } from "@/lib/financial-model";
import { ARIZONA_INSTALLED_COST_MARKET } from "@/lib/solar-assumptions";

export type LoanTerms = {
  downPaymentPct: number;
  loanRate: number;
  loanTermYears: number;
};

export const DEFAULT_LOAN_TERMS: LoanTerms = {
  downPaymentPct: 0,
  loanRate: 6.49,
  loanTermYears: 20,
};

export function calculateLoanScenario(installedCost: number, terms: LoanTerms) {
  const { downPaymentPct, loanRate, loanTermYears } = terms;
  const downPaymentAmount = Math.round(installedCost * downPaymentPct / 100);
  const principal = Math.max(installedCost - downPaymentAmount, 0);
  const monthlyRate = loanRate / 1_200;
  const payments = loanTermYears * 12;
  const monthlyLoanPayment = monthlyRate > 0
    ? principal * monthlyRate / (1 - (1 + monthlyRate) ** -payments)
    : principal / payments;
  // Rounding each payment to a display dollar can skew a 25-year total by $150.
  const scheduledLoanPayments = Math.round(monthlyLoanPayment * payments);
  const monthsAfterYear20 = Math.max(0, payments - 20 * 12);
  return {
    downPaymentAmount,
    monthlyLoanPayment,
    monthsAfterYear20,
    paymentsAfterYear20: scheduledLoanPayments - Math.round(monthlyLoanPayment * (payments - monthsAfterYear20)),
    scheduledLoanPayments,
    interest: scheduledLoanPayments - principal,
    totalSolarPayments: scheduledLoanPayments + downPaymentAmount,
  };
}

export function parseLeasePayment(value: string) {
  const trimmed = value.trim();
  return /^(?:\d{1,6}(?:\.\d{0,2})?|\.\d{1,2})$/.test(trimmed) ? Number(trimmed) : null;
}

export function compareCashPrices({
  annualSavings, monthlyBill, watts, inverterAdderPerWatt, batteryCost,
}: {
  annualSavings: number;
  monthlyBill: number;
  watts: number;
  inverterAdderPerWatt: number;
  batteryCost: number;
}) {
  const { totalSavings: breakEvenPrice } = calculateTwentyYearSolarCosts({
    annualSavings, monthlyBill, totalSolarPayments: 0,
  });
  const { lowPerWatt, averagePerWatt, highPerWatt } = ARIZONA_INSTALLED_COST_MARKET;
  const scenarios = [
    { label: "Lower", rate: lowPerWatt },
    { label: "Estimate", rate: averagePerWatt },
    { label: "Higher", rate: highPerWatt },
  ].map(({ label, rate }) => {
    const price = Math.round(watts * (rate + inverterAdderPerWatt)) + batteryCost;
    return { label, price, net: breakEvenPrice - price };
  });
  return { breakEvenPrice, scenarios };
}

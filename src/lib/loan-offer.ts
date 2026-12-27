export const EMPTY_LOAN_OFFER = {
  months: "", payment: "", extras: "", cash: "",
  changes: false, initialMonths: "", later: "",
};
export type LoanOffer = typeof EMPTY_LOAN_OFFER;

function moneyCents(text: string) {
  const raw = text.trim();
  if (!/^\$?(?:(?:\d{1,6}|\d{1,3},\d{3})(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw)) return null;
  return Math.round(Number(raw.replace(/[$,]/g, "")) * 100);
}

function monthsOf(text: string) {
  const raw = text.trim();
  return /^\d{1,3}$/.test(raw) && Number(raw) <= 480 && Number(raw) > 0 ? Number(raw) : null;
}

/** Sum a written payment schedule, without inferring interest, offsets or a tax-credit payment. */
export function evaluateLoanOffer(draft: LoanOffer, annualSavings: number) {
  const months = monthsOf(draft.months);
  const start = draft.changes ? monthsOf(draft.initialMonths) : months;
  const payment = moneyCents(draft.payment);
  const later = draft.changes ? moneyCents(draft.later) : payment;
  const extras = moneyCents(draft.extras);
  const cash = moneyCents(draft.cash);
  const errors: Partial<Record<Exclude<keyof LoanOffer, "changes">, string>> = {};
  const dollars = "Use $0 to $999,999.99 with at most two decimal places.";
  if (draft.months.trim() && months === null) errors.months = "Enter 1 to 480 whole months.";
  if (draft.payment.trim() && payment === null) errors.payment = dollars;
  if (draft.extras.trim() && extras === null) errors.extras = dollars;
  if (draft.cash.trim() && !cash) errors.cash = "Enter a positive cash price up to $999,999.99.";
  if (draft.changes && draft.initialMonths.trim() && (!start || (months && start >= months))) {
    errors.initialMonths = "Enter a whole number of months shorter than the total term.";
  }
  if (draft.changes && draft.later.trim() && later === null) errors.later = dollars;
  if (payment === 0 && later === 0) errors.payment = "At least one monthly payment must be above $0.";
  if (!months || !start || payment === null || later === null || extras === null || Object.keys(errors).length) {
    return { errors, summary: null };
  }
  const total = payment * start + later * (months - start) + extras;
  const monthlySavings = Number.isFinite(annualSavings) ? Math.max(0, Math.round(annualSavings * 100 / 12)) : null;
  return {
    errors,
    summary: {
      months, start, total: total / 100, cashDifference: cash === null ? null : (total - cash) / 100,
      difference: monthlySavings === null ? null : (payment - monthlySavings) / 100,
      laterDifference: monthlySavings === null ? null : (later - monthlySavings) / 100,
      change: (later - payment) / 100,
    },
  };
}

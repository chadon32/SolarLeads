import { parseLeasePayment } from "@/lib/financing-comparison";

export const PRICE_UNITS = {
  monthly: "Monthly ($)",
  cents: "PPA (cents/kWh)",
  dollars: "PPA ($/kWh)",
};

export type PriceUnit = keyof typeof PRICE_UNITS;
export type ProviderDraft = { price: string; years: string; increase: string; upfront: string };
export type ProviderQuotes = Record<PriceUnit, ProviderDraft> & { unit: PriceUnit };

export const EMPTY_PROVIDER_DRAFT: ProviderDraft = { price: "", years: "", increase: "", upfront: "" };
export const EMPTY_PROVIDER_QUOTES: ProviderQuotes = {
  unit: "monthly",
  monthly: EMPTY_PROVIDER_DRAFT,
  cents: EMPTY_PROVIDER_DRAFT,
  dollars: EMPTY_PROVIDER_DRAFT,
};

function readRate(raw: string, cents: boolean) {
  const value = raw.trim();
  const pattern = cents
    ? /^(?:\d{1,3}(?:\.\d{0,4})?|\.\d{1,4})$/
    : /^(?:\d(?:\.\d{0,6})?|\.\d{1,6})$/;
  if (!pattern.test(value)) return null;
  const dollars = Number(value) / (cents ? 100 : 1);
  return dollars <= 2 ? dollars : null;
}

/** Illustrative scheduled payments only. Never infer missing costs or extend a provider's term. */
export function evaluateProviderQuote(quotes: ProviderQuotes, annualKwh: number, annualSavings: number) {
  const unit = quotes.unit;
  const draft = quotes[unit];
  const price = unit === "monthly" ? parseLeasePayment(draft.price) : readRate(draft.price, unit === "cents");
  const years = /^\d{1,2}$/.test(draft.years.trim()) ? Number(draft.years) : 0;
  const percent = draft.increase.trim();
  const increase = /^(?:\d{1,2}(?:\.\d{0,3})?|\.\d{1,3})$/.test(percent) && Number(percent) <= 20
    ? Number(percent) : null;
  const upfront = parseLeasePayment(draft.upfront);
  const hasEnergy = Number.isFinite(annualKwh) && annualKwh > 0;
  const savings = Number.isFinite(annualSavings) ? Math.max(0, annualSavings) : 0;
  const errors = {
    price: Boolean(draft.price.trim()) && price === null,
    years: Boolean(draft.years.trim()) && (!years || years > 40),
    increase: Boolean(percent) && increase === null,
    upfront: Boolean(draft.upfront.trim()) && upfront === null,
  };
  const yearOnePrice = price === null ? null : unit === "monthly" ? price * 12 : hasEnergy ? price * annualKwh : null;
  const monthly = yearOnePrice === null ? null : yearOnePrice / 12;
  const summary = {
    errors, monthly, hasEnergy, price,
    breakEvenRate: hasEnergy ? savings / annualKwh : null,
  };
  if (yearOnePrice === null || years < 1 || years > 40 || increase === null || upfront === null) {
    return { ...summary, contract: null };
  }

  // The first increase applies to year two. Keep full precision until displaying money.
  let total = upfront;
  let yearly = yearOnePrice;
  let firstHigherYear: number | null = null;
  for (let year = 1; year <= years; year++) {
    yearly = yearOnePrice * (1 + increase / 100) ** (year - 1);
    total += yearly;
    if (firstHigherYear === null && yearly > savings + 0.005) firstHigherYear = year;
  }
  const totalPaid = Math.round(total * 100) / 100;
  const contract = {
    years,
    increase,
    upfront,
    lastMonthly: yearly / 12,
    totalPaid,
    netSavings: (Math.round(savings * years * 100) - Math.round(totalPaid * 100)) / 100,
    firstHigherYear,
  };
  return { ...summary, contract };
}

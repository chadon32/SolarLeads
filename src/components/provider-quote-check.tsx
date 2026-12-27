import { useState } from "react";
import {
  EMPTY_PROVIDER_DRAFT, PRICE_UNITS, type PriceUnit, type ProviderDraft,
  type ProviderQuotes, type evaluateProviderQuote,
} from "@/lib/provider-quote";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const energy = new Intl.NumberFormat("en-US");
const fieldLabels = {
  monthly: "Monthly price from your lease or PPA quote",
  cents: "PPA price in cents per kWh",
  dollars: "PPA price in dollars per kWh",
};

export function ProviderQuoteCheck({
  quotes, result, annualKwh, annualSavings, onChange,
}: {
  quotes: ProviderQuotes;
  result: ReturnType<typeof evaluateProviderQuote>;
  annualKwh: number;
  annualSavings: number;
  onChange: (quotes: ProviderQuotes) => void;
}) {
  const { unit } = quotes;
  const draft = quotes[unit];
  const { monthly, errors, hasEnergy, breakEvenRate, contract } = result;
  const monthlySavings = annualSavings / 12;
  const difference = monthly === null ? null : Math.round((monthlySavings - monthly) * 100) / 100;
  const perKwh = unit !== "monthly";
  const hasTerms = Boolean(draft.increase || draft.upfront || draft.years);
  const [expanded, setExpanded] = useState(hasTerms);
  const invalidPrice = perKwh
    ? unit === "cents" ? "Enter 0 to 200 cents with up to 4 decimal places." : "Enter $0 to $2 with up to 6 decimal places."
    : "Enter 0 to 999999.99, without a dollar sign or commas.";

  function field(key: keyof ProviderDraft, label: string, placeholder: string, message: string) {
    const errorId = "provider-" + key + "-error";
    return (
      <div className="min-w-0">
        <label className="block">
          <span className="field-label">{label}</span>
          <input
            type="text"
            inputMode={key === "years" ? "numeric" : "decimal"}
            autoComplete="off"
            maxLength={16}
            aria-invalid={errors[key]}
            aria-describedby={errors[key] ? errorId : key === "price" ? "provider-hint" : "provider-terms"}
            value={draft[key]}
            onChange={event => onChange({ ...quotes, [unit]: { ...draft, [key]: event.target.value } })}
            placeholder={placeholder}
            className="field-input mt-1 min-h-11 w-full"
          />
        </label>
        {errors[key] && <p id={errorId} role="alert" className="mt-1 text-sm text-cost">{message}</p>}
      </div>
    );
  }

  return (
    <section aria-label="Check your provider quote" className="mt-3 grid min-w-0 gap-3 rounded-control bg-night/60 p-3">
      <label className="block min-w-0">
        <span className="field-label">How is the price listed?</span>
        <select
          value={unit}
          onChange={event => {
            const unit = event.target.value as PriceUnit;
            const next = quotes[unit];
            setExpanded(Boolean(next.years || next.upfront || next.increase));
            onChange({ ...quotes, unit });
          }}
          className="field-input mt-1 min-h-11 w-full min-w-0"
        >
          {Object.entries(PRICE_UNITS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {field("price", fieldLabels[unit], unit === "monthly" ? "e.g. 120" : unit === "cents" ? "e.g. 12.5" : "e.g. 0.125", invalidPrice)}
      <p id="provider-hint" className="text-xs leading-5 text-ink-muted">
        {perKwh ? (
          hasEnergy ? <>A power purchase agreement (PPA) charges for generated electricity.
          We use all {energy.format(annualKwh)} kWh of modeled year-one output, including exports.
          {" "}12.5 cents = $0.125 per kWh.</> : "A per-kWh comparison needs a layout with estimated production."
        ) : "Enter the average monthly payment in year one, before any annual increases. Change the price type above for a rate per kWh."}
      </p>
      <div aria-live="polite" aria-atomic="true" className="grid gap-2">
        <dl className="divide-y divide-ridge text-sm text-ink-muted">
          <QuoteValue label="Bill savings before payment" value={dollars.format(monthlySavings) + "/mo"} />
          <QuoteValue label="Provider payment" value={monthly === null ? "No quote" : dollars.format(monthly) + "/mo"} />
          {difference !== null && (
            <QuoteValue label="Year-one effect" value={difference === 0 ? "Break-even" :
              dollars.format(Math.abs(difference)) + (difference < 0 ? " more/mo" : " less/mo")} />
          )}
        </dl>
        {difference !== null && difference < 0 && (
          <p className="text-sm leading-6 text-amber-100">
            The payment is more than the modeled bill savings. You would pay {dollars.format(-difference)} more per month on average, before upfront costs.
          </p>
        )}
        {perKwh && breakEvenRate !== null && (
          <p className="text-xs leading-5 text-ink-muted">
            Year-one break-even rate: {(breakEvenRate * 100).toFixed(2)} cents/kWh before upfront costs.
            This is based on your modeled bill savings, not the utility retail rate.
          </p>
        )}
      </div>
      <details className="min-w-0 border-t border-ridge" open={expanded}
        onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-sky-200">
          Check the full contract
        </summary>
        <p id="provider-terms" className="mb-3 text-xs leading-5 text-ink-muted">
          Use the signed or proposed terms. Enter 0 if there is no upfront cost or annual increase.
          The annual increase (escalator) starts in year two.
        </p>
        <div className="grid gap-3">
          {field("years", "Contract length (years)", "1 to 40", "Enter a whole number from 1 to 40.")}
          {field("increase", "Annual increase (%)", "e.g. 2.9", "Enter 0 to 20 with up to 3 decimal places.")}
          {field("upfront", "Upfront fees and deposit ($)", "e.g. 0", "Enter 0 to 999999.99, without a dollar sign or commas.")}
        </div>
        <div role="status" className="mt-3 text-sm leading-6 text-ink-muted">
          {contract ? (
            <>
              <dl className="divide-y divide-ridge">
                <QuoteValue label={"Year " + contract.years + " payment"} value={dollars.format(contract.lastMonthly) + "/mo"} />
                <QuoteValue label="Total paid to provider, including upfront" value={dollars.format(contract.totalPaid)} />
                <QuoteValue label={contract.years + "-year difference vs. utility alone"}
                  value={contract.netSavings === 0 ? "Break-even" : dollars.format(Math.abs(contract.netSavings)) + (contract.netSavings < 0 ? " more" : " less")} />
              </dl>
              {contract.firstHigherYear !== null && (
                <p className="mt-2 text-amber-100">
                  Starting in year {contract.firstHigherYear}, recurring payments exceed the modeled bill savings.
                </p>
              )}
            </>
          ) : <p>Enter a valid price and all three terms to see the total.</p>}
        </div>
        <p className="mt-2 text-xs leading-5 text-ink-muted">
          This illustration holds annual production and dollar savings flat. Actual bills and generation vary.
          It excludes other fees, buyouts, transfer terms and guarantees.
          {" "}<a className="text-sky-200 underline" href="https://consumer.ftc.gov/articles/solar-power-your-home" target="_blank" rel="noreferrer">FTC solar checklist</a>
        </p>
      </details>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <span className="text-xs text-ink-muted">Private to this estimate. Each price type keeps its own inputs.</span>
        <button type="button" disabled={!draft.price && !hasTerms}
          onClick={() => onChange({ ...quotes, [unit]: EMPTY_PROVIDER_DRAFT })}
          className="min-h-11 text-sm font-semibold text-sky-200 underline underline-offset-4 disabled:opacity-50">
          Clear this quote
        </button>
      </div>
    </section>
  );
}

function QuoteValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3 py-2">
      <dt>{label}</dt>
      <dd className="font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

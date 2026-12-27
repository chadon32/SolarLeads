import { ArrowUpRight, ChevronDown, House, RotateCcw } from "lucide-react";
import { formatCurrency } from "@/lib/number-format";
import { ARIZONA_FIXED_MONTHLY_CHARGE } from "@/lib/solar-assumptions";
import { solarBillBreakdown } from "@/lib/solar-savings";
import { compareUtilityPlan, DEFAULT_UTILITY_INPUTS, type UtilityInputs } from "@/lib/utility-comparison";

const fields = [
  { key: "retail", label: "Electricity price", unit: "cents/kWh" },
  { key: "exportRate", label: "Export credit", unit: "cents/kWh" },
  { key: "fixed", label: "Fixed fee", unit: "$/month" },
] as const;
const energy = (kwh: number) => kwh.toLocaleString("en-US") + " kWh";

export function SolarBillBreakdown({ annualKwh, monthlyBill, inputs, onChange }: {
  annualKwh: number;
  monthlyBill: number;
  inputs: UtilityInputs;
  onChange: (draft: UtilityInputs) => void;
}) {
  if (annualKwh <= 0) return null;
  const base = solarBillBreakdown({ annualKwh, monthlyBill });
  const { errors, result } = compareUtilityPlan(inputs, annualKwh, monthlyBill);
  const delta = result ? result.annualSavings - base.annualSavings : 0;
  return (
    <section aria-labelledby="solar-flow-heading" className="min-w-0 rounded-card border border-ridge bg-night/50 p-4 sm:p-5">
      <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr] lg:gap-10">
        <div>
          <h3 id="solar-flow-heading" className="text-lg font-semibold text-ink">Where your solar power goes</h3>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">{energy(annualKwh)} <span className="text-sm font-medium text-ink-muted">in year one</span></p>
          <div aria-hidden="true" className="mt-3 flex h-3 overflow-hidden rounded-full bg-sky-300">
            <div className="bg-sun" style={{ width: (base.directKwh / annualKwh * 100) + "%" }} />
          </div>
          <dl className="mt-3 space-y-2 text-sm tabular-nums">
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt className="flex items-center gap-2"><House aria-hidden="true" className="h-4 w-4 text-sun" />Used at home</dt>
              <dd className="font-semibold">{energy(base.directKwh)}</dd>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt className="flex items-center gap-2"><ArrowUpRight aria-hidden="true" className="h-4 w-4 text-sky-300" />Sent to the grid</dt>
              <dd className="font-semibold">{energy(base.exportedKwh)}</dd>
            </div>
          </dl>
        </div>
        <div className="text-sm leading-6 text-ink-muted lg:self-center">
          <p className="font-semibold text-ink">Why you still have a utility bill</p>
          <p className="mt-1">Using solar as it&rsquo;s generated avoids about <strong className="text-ink">{formatCurrency(base.directSavings)}</strong> in purchases.
            Selling the rest back earns an estimated <strong className="text-ink">{formatCurrency(base.exportSavings)}</strong> in bill credits this year.</p>
          <p className="mt-2">Grid power at night can cost more than you earn for daytime exports.
            Our example also keeps a {formatCurrency(ARIZONA_FIXED_MONTHLY_CHARGE)} monthly fee.</p>
          {base.capped && <p className="mt-2 text-amber-100">This layout already offsets all modeled energy charges. We don&rsquo;t count extra credits as cash.</p>}
        </div>
      </div>
      <details className="group mt-4 border-t border-ridge">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 pt-2 text-base font-semibold text-sky-200">
          Try my utility rates
          <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 group-open:rotate-180" />
        </summary>
        <p id="utility-explanation" className="text-sm leading-6 text-ink-muted">
          Compare against the same {formatCurrency(monthlyBill)} monthly bill. Use the energy price on your statement, not the total divided by usage.
          For example, $0.155 per kWh is 15.5 cents. Enter 0 if your plan gives no export credit.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {fields.map(({ key, label, unit }) => (
            <div key={key} className="min-w-0">
              <label className="field-label block" htmlFor={`utility-${key}`}>{label} <span className="font-normal text-ink-muted">({unit})</span></label>
              <input id={`utility-${key}`} type="text" inputMode="decimal" autoComplete="off" className="field-input mt-2 tabular-nums"
                value={inputs[key]} onChange={(event) => onChange({ ...inputs, [key]: event.target.value })}
                aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `utility-error-${key}` : "utility-explanation"} />
              {errors[key] && <p id={`utility-error-${key}`} className="mt-1 text-sm text-rose-200">{errors[key]}</p>}
            </div>
          ))}
        </div>
        <label htmlFor="utility-direct" className="field-label mt-4 flex justify-between gap-2">
          Solar used as it&rsquo;s generated <span aria-hidden="true" className="text-sun">{inputs.directPercent}%</span>
        </label>
        <input type="range" id="utility-direct" min={0} max={100} step={5} className="h-11 w-full accent-sun"
          value={inputs.directPercent} aria-valuetext={inputs.directPercent + "%"} aria-describedby="utility-direct-hint"
          onChange={(event) => onChange({ ...inputs, directPercent: Number(event.target.value) })} />
        <p id="utility-direct-hint" className="text-sm text-ink-muted">
          Try a higher share if you run appliances or charge a car in daylight. Direct use is limited to your estimated total usage.
        </p>
        <div aria-live="polite" aria-atomic="true" className="mt-4 rounded-card bg-raised p-4">
          {result ? <>
            <dl className="grid gap-3 tabular-nums sm:grid-cols-3">
              <div><dt className="text-sm text-ink-muted">Utility bill with solar</dt><dd className="text-xl font-semibold">{formatCurrency(result.remainingBill)}/mo</dd></div>
              <div><dt className="text-sm text-ink-muted">First-year savings</dt><dd className="text-xl font-semibold">{formatCurrency(result.annualSavings)}</dd></div>
              <div><dt className="text-sm text-ink-muted">Implied annual use</dt><dd className="text-xl font-semibold">{energy(result.usageKwh ?? 0)}</dd></div>
            </dl>
            <p className="mt-3 text-sm font-semibold text-ink">{delta === 0 ? "Same first-year savings as your estimate."
              : `${formatCurrency(Math.abs(delta))} ${delta > 0 ? "more" : "less"} in first-year savings than your estimate.`}</p>
            {result.capped && <p className="mt-2 text-sm text-ink-muted">Credits are capped at your energy charges. The fixed fee remains.</p>}
          </> : <p className="text-sm text-ink">Check the highlighted rates to compare this plan.</p>}
        </div>
        <p className="mt-3 text-sm leading-6 text-ink-muted">
          This is a flat-rate comparison, not a utility quote. It excludes time-of-use pricing, demand charges, battery dispatch and financing.
          Changes stay in this tab until refresh and do not change your report.
        </p>
        <button type="button" className="btn btn-quiet mt-1 gap-2" onClick={() => onChange(DEFAULT_UTILITY_INPUTS)}>
          <RotateCcw aria-hidden="true" className="h-4 w-4" />Reset comparison rates
        </button>
      </details>
    </section>
  );
}

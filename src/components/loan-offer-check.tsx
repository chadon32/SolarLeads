import { useRef, useState } from "react";
import { EMPTY_LOAN_OFFER, evaluateLoanOffer, type LoanOffer } from "@/lib/loan-offer";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function monthlyChange(amount: number) {
  if (amount === 0) return "Even with today's bill";
  return dollars.format(Math.abs(amount)) + (amount > 0 ? " more" : " less") + " per month";
}

export function LoanOfferCheck({ draft, onChange, annualSavings, layout }: {
  draft: LoanOffer;
  onChange: (next: LoanOffer) => void;
  annualSavings: number;
  layout: string;
}) {
  const { errors, summary } = evaluateLoanOffer(draft, annualSavings);
  const [open, setOpen] = useState(() => Object.values(draft).some(Boolean));
  const toggle = useRef<HTMLButtonElement>(null);
  function field(name: Exclude<keyof LoanOffer, "changes">, label: string, example: string) {
    const integer = name === "months" || name === "initialMonths";
    const error = errors[name];
    const id = "loan-offer-" + name;
    return (
      <div className="min-w-0">
        <label className="field-label" htmlFor={id}>{label}</label>
        <input
          className="field-input mt-1 min-h-11 w-full" type="text" inputMode={integer ? "numeric" : "decimal"}
          autoComplete="off" id={id} maxLength={integer ? 6 : 20} value={draft[name]}
          onChange={e => onChange({ ...draft, [name]: e.target.value })} placeholder={example}
          aria-invalid={Boolean(error)} aria-describedby={error ? id + "-error" : name === "extras" ? "loan-offer-help" : undefined}
        />
        {error && <p className="mt-1 text-sm text-cost" role="alert" id={id + "-error"}>{error}</p>}
      </div>
    );
  }
  return (
    <section aria-label="Written loan offer" className="mt-3 min-w-0 border-y border-ridge">
      <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 py-2 text-left text-sm font-semibold text-sky-100"
        ref={toggle} aria-expanded={open} aria-controls="written-loan-offer" onClick={() => setOpen(!open)}>
        Check a written loan offer <span aria-hidden="true">{open ? "-" : "+"}</span>
      </button>
      <div id="written-loan-offer" hidden={!open}>
        <div className="grid min-w-0 gap-3 pb-3">
          <p className="text-sm leading-6 text-ink-dim">
            Check the same system ({layout}). Your entries stay on this page and won&rsquo;t change your estimate or report.
          </p>
          {field("months", "Total term (months)", "e.g. 240 for 20 years")}
          {field("payment", "Starting monthly payment ($)", "e.g. 125.50")}
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-semibold text-ink">
            <input type="checkbox" checked={draft.changes} className="size-5 shrink-0 accent-sky-300"
              onChange={e => onChange({ ...draft, changes: e.target.checked })} />
            My monthly payment changes once
          </label>
          {draft.changes && <>
            {field("initialMonths", "Months at starting payment", "e.g. 18")}
            {field("later", "New monthly payment ($)", "e.g. 165.00")}
          </>}
          {field("extras", "Payments outside the monthly schedule ($)", "Enter 0 if none")}
          <p className="text-xs leading-5 text-ink-dim" id="loan-offer-help">
            Include the down payment, separate fees and any lump sum for this schedule. Don&rsquo;t count financed fees twice.
          </p>
          {field("cash", "Same system cash price ($, optional)", "e.g. 19,900")}
          <div role="status" aria-atomic="true" className="grid min-w-0 gap-2 rounded-control bg-white/5 p-3 text-sm leading-6 text-ink-muted">
            {summary ? <>
              <p className="font-semibold text-ink">Total payments over {summary.months} months</p>
              <p className="break-words text-xl font-semibold tabular-nums text-sky-100">{dollars.format(summary.total)}</p>
              {summary.cashDifference !== null && <p>
                {summary.cashDifference === 0 ? "Matches the cash price." :
                  dollars.format(Math.abs(summary.cashDifference)) + (summary.cashDifference > 0 ? " above" : " below") + " the cash price."}
              </p>}
              {summary.difference !== null && <>
                <p className="border-t border-ridge pt-2 font-semibold text-ink">Loan + electricity vs. today</p>
                <p>At first: <strong className={summary.difference > 0 ? "text-amber-100" : "text-sky-100"}>{monthlyChange(summary.difference)}</strong>.</p>
              </>}
              {draft.changes && summary.laterDifference !== null && <p>
                From month {summary.start + 1}: <strong className={summary.laterDifference > 0 ? "text-amber-100" : "text-sky-100"}>{monthlyChange(summary.laterDifference)}</strong>.
                {summary.change !== 0 && <> The loan payment {summary.change > 0 ? "rises" : "falls"} by {dollars.format(Math.abs(summary.change))}.</>}
              </p>}
              <p className="text-xs leading-5">Bill savings stay flat. The loan total includes separate payments but not electricity bills, tax credits or discounting.</p>
            </> : <p>{Object.keys(errors).length ? "Correct the highlighted amounts to see the total." :
              "Enter the term, monthly payments and any separate payments to see the total."}</p>}
          </div>
          <button type="button" className="min-h-11 text-sm font-semibold text-sky-200 underline underline-offset-4"
            onClick={() => { onChange(EMPTY_LOAN_OFFER); toggle.current?.focus(); }}>Clear written offer</button>
        </div>
      </div>
    </section>
  );
}

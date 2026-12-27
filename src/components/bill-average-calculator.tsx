import { useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { BILL_MONTHS, calculateBillAverage, MAX_MONTHLY_BILL } from "@/lib/bill-average";

type Props = { currentBill: number; onApply: (amount: number) => void };
const BillHistoryImport = dynamic(() => import("./bill-history-import"), {
  loading: () => <p role="status" className="py-3 text-sm text-ink-muted">Opening the history importer...</p>,
});
const money = (value: number) => "$" + value.toLocaleString("en-US");

export function ExactBillEditor({ currentBill, onApply }: Props) {
  const id = useId();
  const [draft, setDraft] = useState<{ original: number; value: string } | null>(null);
  const raw = draft?.original === currentBill ? draft.value : String(currentBill);
  const amount = Number(raw.trim().replaceAll(",", ""));
  const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(raw.trim()) && amount >= 1 && amount <= MAX_MONTHLY_BILL;
  return (
    <form className="mt-3" onSubmit={(event) => {
      event.preventDefault();
      if (!valid) return;
      setDraft(null);
      onApply(amount);
    }}>
      <label htmlFor={id} className="field-label">Exact monthly bill ($)</label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input id={id} value={raw} type="text" inputMode="numeric" autoComplete="off"
          className="field-input min-w-0 flex-1 basis-24 tabular-nums"
          onChange={(event) => setDraft({ original: currentBill, value: event.target.value })}
          aria-invalid={!valid} aria-describedby={id + "-feedback"} />
        <button className="btn btn-primary px-4" type="submit" disabled={!valid || amount === currentBill}>Update bill</button>
      </div>
      <p className="mt-1 text-sm leading-5 text-ink-muted" aria-live="polite" id={id + "-feedback"}>
        {!valid ? <span className="text-rose-200">Enter a whole dollar amount from $1 to {money(MAX_MONTHLY_BILL)}.</span>
          : amount !== currentBill ? `Select Update bill to replace ${money(currentBill)} in your estimate and report.`
          : `Based on a ${money(currentBill)} average bill. Your panel count stays the same when you edit it.`}
      </p>
    </form>
  );
}

export function BillAverageCalculator({ currentBill, onApply }: Props) {
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [applied, setApplied] = useState<number | null>(null);
  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };
  return (
    <div className="text-left">
      <button ref={toggle} type="button" aria-expanded={open} aria-controls={id}
        className="min-h-11 text-sm font-semibold text-sky-200 underline decoration-sky-200/40 underline-offset-4"
        onClick={() => { setApplied(null); setOpen(!open); }}>
        Calculate my monthly average
      </button>
      <div id={id} hidden={!open}>
        {open && <BillHistoryEditor onCancel={close} onApply={amount => {
          onApply(amount);
          setApplied(amount);
          close();
        }} />}
      </div>
      <span aria-live="polite" aria-atomic="true" className="block text-sm text-ink-muted">
        {!open && applied !== null && applied === currentBill ? `Estimate now uses ${money(applied)} per month.` : ""}
      </span>
    </div>
  );
}

function BillHistoryEditor({ onApply, onCancel }: { onApply: Props["onApply"]; onCancel: () => void }) {
  const id = useId();
  const [mode, setMode] = useState<"annual" | "months" | "import">("annual");
  const monthChoice = useRef<HTMLInputElement>(null);
  const [importNotice, setImportNotice] = useState("");
  const [annualTotal, setAnnualTotal] = useState("");
  const [months, setMonths] = useState<string[]>(() => BILL_MONTHS.map(() => ""));
  const annual = mode === "annual";
  const result = calculateBillAverage(annual ? { annualTotal } : { months });
  const summary = result.problem === "invalid" ? "Check the marked amounts. Use dollars and up to two decimal places."
    : result.problem === "range" ? `The estimate supports a monthly average from $1 to ${money(MAX_MONTHLY_BILL)}.`
    : result.problem === "incomplete" ? (annual ? "Enter the total from 12 months of bills." : "Enter at least two months to see an average.")
    : `${money(result.monthlyBill!)} per month, rounded from ${result.count} months.${result.count < 12 ? " Partial year: seasonal bills may change this average." : ""}`;
  return (
    <section aria-label="Bill history calculator" className="mb-3 rounded-card border border-ridge bg-night/60 p-4">
      <fieldset>
        <legend className="text-base font-semibold text-ink">Which figures do you have?</legend>
        <div className="mt-1 flex flex-wrap gap-x-5">
          {([["annual", "12-month total"], ["months", "Individual bills"], ["import", "Import billing history"]] as const).map(([value, label]) => (
            <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-ink">
              <input ref={value === "months" ? monthChoice : undefined} type="radio" name={id} checked={mode === value}
                onChange={() => { setImportNotice(""); setMode(value); }} />{label}
            </label>
          ))}
        </div>
      </fieldset>
      {mode === "import" ? <BillHistoryImport months={months}
        onReview={(values, count) => {
          setMonths(values);
          setImportNotice(count + (count === 1 ? " charge imported." : " charges imported.") + " Review the amounts below.");
          setMode("months");
          monthChoice.current?.focus();
        }} onCancel={() => { setMode("months"); monthChoice.current?.focus(); }} /> : <>
      {!annual && importNotice && <p className="mb-2 text-sm font-semibold text-sky-100">{importNotice}</p>}
      <p id={id + "-help"} className="mb-3 text-sm leading-6 text-ink-muted">{annual
        ? "Use electricity charges for the full 12 months, not your current account balance."
        : "Use bills from the last 12 months. Leave missing months blank; enter 0 only if that month's charge was zero."}</p>
      <div className={annual ? "" : "grid grid-cols-2 gap-3 sm:grid-cols-3"}>
        {(annual ? ["12-month electricity total"] : BILL_MONTHS).map((label, index) => {
          const bad = result.invalid.includes(index);
          const errorId = id + "-error-" + index;
          return <div key={label}>
            <label className="block text-sm text-ink">{label} ($)
              <input type="text" inputMode="decimal" autoComplete="off" maxLength={20} className="field-input mt-1 min-h-11"
                placeholder={annual ? "e.g. 2,400" : "Amount"} value={annual ? annualTotal : months[index]}
                aria-invalid={bad} aria-describedby={id + "-help" + (bad ? " " + errorId : "")}
                onChange={event => {
                  const value = event.target.value;
                  if (annual) setAnnualTotal(value);
                  else setMonths(previous => previous.map((old, i) => i === index ? value : old));
                }} />
            </label>
            {bad && <p id={errorId} className="mt-1 text-xs text-amber-100">Enter a nonnegative amount, for example 125.50.</p>}
          </div>;
        })}
      </div>
      <p role="status" className="mt-4 text-sm font-semibold text-ink">{summary}</p>
      <p className="mt-1 text-xs leading-5 text-ink-dim">Only the average is applied to your estimate. Closing this calculator clears the amounts you entered.</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary min-h-11" disabled={result.monthlyBill === null}
          onClick={() => { if (result.monthlyBill !== null) onApply(result.monthlyBill); }}>Use this average</button>
        <button type="button" className="btn btn-quiet min-h-11" onClick={onCancel}>Cancel</button>
      </div>
      </>}
    </section>
  );
}

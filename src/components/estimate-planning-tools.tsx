import { useRef, useState, type RefObject } from "react";
import { buildInstallerMeetingBrief, compareCashOffers, compareInstallerQuote, readCashQuote, type CashQuoteDraft } from "@/lib/installer-quote-comparison";
import { compareSetups, type EstimateSnapshot, type SetupControls } from "@/lib/setup-comparison";

const card = "min-w-0 rounded-card border border-ridge bg-night/50 p-4 sm:p-5";
const action = "min-h-11 rounded-full border border-ridge px-4 text-sm font-semibold text-ink hover:border-sky-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200";

export function ScenarioComparison({ current, baseline, onPin, onApply, onReview }: {
  current: EstimateSnapshot;
  baseline: EstimateSnapshot | null;
  onReview?: () => void;
  onPin: (value: EstimateSnapshot | null) => void;
  onApply: (setup: SetupControls) => void;
}) {
  const pinButton = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const comparison = baseline ? compareSetups(baseline, current) : null;
  return (
    <section aria-labelledby="compare-setups-heading" className={card}>
      <h3 id="compare-setups-heading" className="text-lg font-semibold text-ink">Compare two setups</h3>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        Pin this estimate, then change your bill, panel layout, or equipment. Return here to see what changed.
        The baseline stays with this roof until you refresh or leave the estimate.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={pinButton} type="button" className={action} onClick={() => { setNotice(""); onPin({ ...current }); }}>
          {baseline ? "Replace baseline with current" : "Pin current setup"}
        </button>
        {baseline && <button type="button" className={action} onClick={() => {
          setNotice("");
          onPin(null);
          pinButton.current?.focus();
        }}>Clear baseline</button>}
        {baseline && comparison?.canSwap && <button type="button" className={action} onClick={() => {
          onApply(baseline);
          onPin({ ...current });
          setNotice(`Setups swapped. Now using ${baseline.panelCount} ${baseline.module} panels, ${baseline.inverter}, ${baseline.battery}, and a $${baseline.monthlyBill} monthly bill. Your other setup is pinned.`);
        }}>Swap setups</button>}
      </div>
      <p role="status" className="mt-2 text-sm font-semibold text-sky-100">
        {comparison?.summary ?? "No baseline pinned."}
      </p>
      <span className="sr-only" aria-live="polite" aria-atomic="true">{notice}</span>
      {comparison && <>
        {comparison.canSwap && <p className="mt-1 text-sm leading-6 text-ink-muted">Swap to use the pinned setup in the roof model and report form. Your current setup becomes the baseline, so you can switch back. Nothing is submitted.</p>}
        <table className="mt-3 w-full table-fixed border-collapse text-left text-xs leading-5 text-ink sm:text-sm">
          <caption className="sr-only">Pinned baseline and current estimate for this roof</caption>
          <thead className="text-ink-muted"><tr role="row" className="max-sm:grid max-sm:grid-cols-2">
            <th scope="col" className="px-1.5 py-2 max-sm:sr-only">Measure</th>
            <th scope="col" className="px-1.5 py-2">Baseline</th>
            <th scope="col" className="px-1.5 py-2 text-sky-100">Current</th>
          </tr></thead>
          <tbody>{comparison.rows.map(({ label, baseline: pinned, current: active }) => (
            <tr key={label} role="row" className="border-t border-ridge max-sm:grid max-sm:grid-cols-2">
              <th scope="row" className="break-words px-1.5 py-2 align-top font-medium max-sm:col-span-2 max-sm:pb-0 max-sm:font-semibold">{label}</th>
              <td className="min-w-0 break-words px-1.5 py-2 align-top text-ink-muted max-sm:pt-1">{pinned}</td>
              <td className="min-w-0 break-words px-1.5 py-2 align-top text-sky-100 max-sm:pt-1">
                {active !== pinned ? <strong>{active}</strong> : active}
              </td>
            </tr>
          ))}</tbody>
        </table>
        {comparison?.canSwap && onReview && (
          <div className="mt-4 border-t border-ridge pt-4">
            <p className="mb-2 text-sm leading-6 text-ink-dim">
              The report will use your current {current.panelCount}-panel setup, not the baseline. You can review it before sending.
            </p>
            <button type="button" onClick={onReview} className={action}>Review current setup for report</button>
          </div>
        )}
        <a href={"data:text/plain;charset=utf-8," + encodeURIComponent(comparison.text)}
          download="SolarTelligence-setup-comparison.txt" className={`mt-3 inline-flex items-center ${action}`}>Download setup comparison (.txt)</a>
        <p className="mt-1 text-xs leading-5 text-ink-dim">Includes both bills, equipment choices and estimates. No address, contact information or private report link.</p>
      </>}
    </section>
  );
}

function CashQuoteFields({ draft, onChange, prefix, priceRef }: {
  draft: CashQuoteDraft;
  onChange: (value: CashQuoteDraft) => void;
  prefix: string;
  priceRef?: RefObject<HTMLInputElement | null>;
}) {
  const { invalidPrice, invalidSize } = readCashQuote(draft);
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {([
        ["price", "Quoted cash price ($)", "e.g. 24,000", invalidPrice, "Enter a price greater than zero, such as 24,000."],
        ["size", "Quoted system size (kW DC)", "e.g. 8.4", invalidSize, "Enter a size greater than zero in kW, such as 8.4."],
      ] as const).map(([key, label, placeholder, invalid, error]) => (
        <div key={key} className="min-w-0">
          <label className="field-label" htmlFor={`${prefix}-${key}`}>{label}</label>
          <input id={`${prefix}-${key}`} type="text" inputMode="decimal" autoComplete="off" maxLength={24}
            ref={key === "price" ? priceRef : undefined}
            placeholder={placeholder} value={draft[key]} aria-invalid={invalid}
            aria-describedby={invalid ? `${prefix}-${key}-error ${prefix}-help` : `${prefix}-help`}
            className="field-input mt-1.5 min-h-11"
            onChange={event => onChange({ ...draft, [key]: event.target.value })} />
          {invalid && <p id={`${prefix}-${key}-error`} className="mt-1 text-sm text-amber-100">{error}</p>}
        </div>
      ))}
    </div>
  );
}

export function InstallerQuoteComparison({ draft, second, modelRate, modeledWatts, onChange, onSecondChange }: {
  draft: CashQuoteDraft;
  second: CashQuoteDraft | null;
  onSecondChange: (value: CashQuoteDraft | null) => void;
  modelRate: number;
  modeledWatts: number;
  onChange: (value: CashQuoteDraft) => void;
}) {
  const priceInput = useRef<HTMLInputElement>(null);
  const { comparison } = compareInstallerQuote(draft, modelRate);
  const offers = second && compareCashOffers(draft, second);
  const brief = comparison ? buildInstallerMeetingBrief(comparison, modelRate, modeledWatts) : null;
  return (
    <section aria-labelledby="cash-quote-heading" className={`mt-4 ${card}`}>
      <h4 id="cash-quote-heading" className="text-base font-semibold text-ink">Check an installer&apos;s cash quote</h4>
      <p id="cash-quote-help" className="mt-1 text-sm leading-6 text-ink-muted">
        Use the solar-only price before incentives. Exclude batteries, roof work, and financing fees.
        These inputs stay in this estimate and are not sent with your report.
      </p>
      <fieldset className="mt-3 min-w-0">
        <legend className={second ? "text-sm font-semibold text-ink" : "sr-only"}>Quote A</legend>
        <CashQuoteFields draft={draft} onChange={onChange} prefix="cash-quote" priceRef={priceInput} />
      </fieldset>
      <div className="mt-3 border-t border-ridge pt-3 text-sm leading-6">
        <p className="text-ink-muted">Modeled solar-only price: <strong className="text-ink">${modelRate.toFixed(2)}/W</strong></p>
        <p role="status" className="font-semibold text-sky-100">
          {comparison
            ? `Your quote: $${comparison.quotePerWatt.toFixed(2)}/W. ${comparison.deltaPerWatt === 0
              ? "Matches the estimate to the nearest cent per watt."
              : `$${Math.abs(comparison.deltaPerWatt).toFixed(2)}/W ${comparison.deltaPerWatt > 0 ? "above" : "below"} the estimate.`}`
            : "Enter both amounts to compare prices per watt."}
        </p>
        <p className="mt-1 text-xs leading-5 text-ink-dim">Price per watt accounts for different system sizes, not differences in production, equipment, or warranties.</p>
      </div>
      {brief && <details className="mt-3 rounded-card border border-ridge p-3">
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-ink">Prepare my installer meeting brief</summary>
        <p className="mb-2 text-xs leading-5 text-ink-muted">Save these numbers and questions for your call. No address or contact details are included.</p>
        <p className="select-text whitespace-pre-line break-words text-sm leading-6 text-ink">{brief}</p>
        <a className={`mt-3 inline-flex items-center ${action}`} download="SolarTelligence-installer-brief.txt"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(brief)}`}>Download brief (.txt)</a>
      </details>}
      {(draft.price || draft.size) && <button type="button" className={`mt-3 ${action}`} onClick={() => {
        onChange({ price: "", size: "" });
        priceInput.current?.focus();
      }}>{second ? "Clear quote A" : "Clear quote"}</button>}
      <div className="mt-4 border-t border-ridge pt-3">
        <button type="button" className={action} aria-expanded={second !== null} aria-controls="second-offer"
          onClick={() => onSecondChange(second ? null : { price: "", size: "" })}>
          {second ? "Remove quote B" : "Compare a second cash quote"}
        </button>
        <div id="second-offer" hidden={!second}>
          {second && <>
            <fieldset className="mt-4 min-w-0">
              <legend className="text-sm font-semibold text-ink">Quote B</legend>
              <p id="cash-quote-b-help" className="mt-1 text-sm leading-6 text-ink-muted">
                Use the same scope as quote A: solar only, before incentives. Leave out financing, batteries and roof work.
              </p>
              <CashQuoteFields draft={second} onChange={onSecondChange} prefix="cash-quote-b" />
            </fieldset>
            <p aria-live="polite" aria-atomic="true" className="mt-4 text-sm font-semibold text-sky-100">
              {offers?.summary ?? "Enter a valid cash price and system size for both quotes to compare them."}
            </p>
            {offers && <>
              <table className="mt-3 w-full table-fixed text-left text-sm text-ink">
                <caption className="sr-only">Installer cash offers side by side</caption>
                <thead><tr>{["Measure", "Quote A", "Quote B"].map(h => <th className="py-2" key={h} scope="col">{h}</th>)}</tr></thead>
                <tbody>{offers.rows.map(([label, a, b]) => <tr key={label} className="border-t border-ridge">
                  <th className="py-2 pr-1 font-medium" scope="row">{label}</th>
                  <td className="break-words pr-1">{a}</td><td className="break-words">{b}</td>
                </tr>)}</tbody>
              </table>
              <p className="mt-2 text-xs leading-5 text-ink-muted">{offers.note}</p>
              <a download="SolarTelligence-cash-offers.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(offers.text)}`}
                className={`mt-3 inline-flex items-center ${action}`}>Download quote comparison</a>
            </>}
            <p className="mt-2 text-xs leading-5 text-ink-dim">Both quotes clear on refresh. The comparison download contains no address or contact details.</p>
          </>}
        </div>
      </div>
    </section>
  );
}

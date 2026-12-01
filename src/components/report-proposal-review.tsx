"use client";

import { useEffect, useRef, useState } from "react";
import { blankProposal, reviewProposal, type ReportBaseline } from "@/lib/report-proposal-review";
import { PanelScheduleTool } from "./panel-schedule-tool";

export function ReportProposalReview({ baseline }: { baseline: ReportBaseline }) {
  const [draft, setDraft] = useState(blankProposal);
  const [resetKey, setResetKey] = useState(0);
  const firstField = useRef<HTMLInputElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const openLinkedWorksheet = () => {
      if (window.location.hash === "#proposal-worksheet" && details.current) details.current.open = true;
    };
    openLinkedWorksheet();
    window.addEventListener("hashchange", openLinkedWorksheet);
    return () => window.removeEventListener("hashchange", openLinkedWorksheet);
  }, []);
  const review = reviewProposal(baseline, draft);
  const dirty = Object.values(draft).some(Boolean);

  return <section aria-labelledby="proposal-review-heading" className="rounded-card border border-sky-200/15 bg-slate-950/50 p-5">
    <p className="text-xs font-semibold text-sky-300">For your installer conversation</p>
    <h2 id="proposal-review-heading" className="mt-2 text-2xl font-semibold text-ink">Compare an installer proposal</h2>
    <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
      Put the design from a written proposal next to your saved roof estimate. No quote yet? Take a worksheet with the numbers and questions to ask.
    </p>
    <details ref={details} id="proposal-worksheet" className="mt-3 scroll-mt-4 border-t border-white/10">
      <summary className="min-h-12 cursor-pointer py-3 font-semibold text-sky-100">Open proposal worksheet</summary>
      <p className="max-w-2xl text-sm leading-6 text-slate-300">
        Use the solar array size in kW DC, not battery size or inverter capacity. For production, use first-year electricity generated, not household usage or bill savings. Leave anything unknown blank.
      </p>
      <div className="mt-4 space-y-3">
        {review.rows.map(({ field, saved, invalid, difference, hasProposal, question }, i) => {
          const id = "proposal-" + field.key;
          return <div key={id} className="grid min-w-0 gap-3 rounded-card border border-white/10 p-4 sm:grid-cols-2">
            <div>
              <h3 className="font-semibold text-ink">{field.label}</h3>
              <p className="mt-1 text-sm text-slate-300">Saved estimate: <strong className="text-ink">{saved}</strong></p>
            </div>
            <div className="min-w-0">
              <label className="field-label" htmlFor={id}>Proposed {field.label.toLowerCase()} ({field.suffix})</label>
              <input ref={i === 0 ? firstField : undefined} id={id} value={draft[field.key]} type="text" autoComplete="off"
                maxLength={20} inputMode={field.digits ? "decimal" : "numeric"} placeholder={"e.g. " + field.example}
                aria-invalid={invalid} aria-describedby={invalid ? id + "-error" : undefined}
                className="field-input mt-1 min-h-11 w-full" onChange={e => setDraft({ ...draft, [field.key]: e.target.value })} />
              {invalid && <p className="mt-1 text-sm text-amber-100" id={id + "-error"}>
                {field.key === "annualKwh" ? "Enter zero or a positive whole number, such as 15,000." :
                  field.digits ? "Enter a positive kW value with up to three decimal places, such as 8.4." :
                  "Enter a positive whole panel count, such as 20."}
              </p>}
            </div>
            <div className="text-sm leading-6 sm:col-span-2">
              {(difference || hasProposal) && <p className="font-semibold text-sky-100">{difference ?? "No saved value to compare."}</p>}
              <p className="text-slate-300">Ask: {question}</p>
            </div>
          </div>;
        })}
      </div>
      <PanelScheduleTool key={resetKey} worksheet={{ count: draft.panelCount, size: draft.systemSizeKw, onFill: (panels, kw) => {
        const focusId = draft.panelCount.trim() ? "proposal-systemSizeKw" : "proposal-panelCount";
        setDraft(previous => ({ ...previous, panelCount: previous.panelCount.trim() ? previous.panelCount : panels, systemSizeKw: previous.systemSizeKw.trim() ? previous.systemSizeKw : kw }));
        document.getElementById(focusId)?.focus();
      } }} />
      <p role="status" aria-atomic="true" className="mt-3 text-sm text-sky-100">
        {review.invalid ? "Correct the highlighted proposal values or leave them blank to download." :
          review.validCount ? review.comparisonCount + " of " + review.validCount + " entered values can be compared with the saved report." :
          "No proposal entered. You can download the worksheet now and fill it in later."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {review.worksheet && <a className="btn btn-secondary min-h-11 px-4 py-2.5" download="SolarTelligence-proposal-worksheet.txt"
          href={"data:text/plain;charset=utf-8," + encodeURIComponent(review.worksheet)}>Download proposal worksheet (.txt)</a>}
        {dirty && <button type="button" className="btn btn-secondary min-h-11 px-4 py-2.5"
          onClick={() => { setDraft(blankProposal); setResetKey(key => key + 1); firstField.current?.focus(); }}>Clear proposal</button>}
      </div>
      <p className="mt-3 max-w-2xl text-xs leading-5 text-slate-400">
        Your entries clear on refresh. They do not change the saved report, create a lead, or contact an installer.
        The worksheet includes no address, contact details, or private report link. Differences are not a rating of the proposal.
      </p>
    </details>
  </section>;
}

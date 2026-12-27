"use client";

import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { SAMPLE_ROOF, sampleRoofEstimate } from "@/lib/illustrative-solar-sample";
import { AC_OUTPUT_FACTOR } from "@/lib/solar-production";
import { STANDARD_BILL_ASSUMPTIONS } from "@/lib/solar-savings";
import { STANDARD_PANEL_WATTS } from "@/lib/solar-assumptions";
import { trackEvent } from "@/lib/analytics";
import { SampleRoofDrawing } from "./sample-roof-drawing";

const eventContext = { placement: "home_sample", content_version: "interactive_v2" };
const money = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 0,
});
const stepButton = "grid size-11 shrink-0 place-items-center rounded-full border border-ridge bg-night text-ink hover:border-sun disabled:cursor-default disabled:opacity-40";

export function SampleSolarReport() {
  const sampleRef = useRef<HTMLElement | null>(null);
  const tried = useRef(false);
  const [count, setCount] = useState<number>(SAMPLE_ROOF.start);
  const [bill, setBill] = useState<number>(SAMPLE_ROOF.bills[1]);
  const estimate = sampleRoofEstimate(count, bill);
  const plan = STANDARD_BILL_ASSUMPTIONS;

  useEffect(() => {
    const element = sampleRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        trackEvent("sample_report_viewed", eventContext);
        observer.disconnect();
      }
    }, { threshold: 0.35 });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function markTried() {
    if (tried.current) return;
    tried.current = true;
    trackEvent("sample_roof_tried", eventContext);
  }

  function changeCount(value: number) {
    markTried();
    setCount(Math.max(SAMPLE_ROOF.min, Math.min(SAMPLE_ROOF.max, value)));
  }

  return (
    <section
      ref={sampleRef}
      aria-labelledby="illustrative-sample-title"
      className="mt-6 overflow-hidden rounded-card border border-ridge bg-dusk text-left sm:mt-8"
      data-testid="illustrative-sample-report"
    >
      <div className="grid md:grid-cols-[1.08fr_1fr]">
        <div className="flex flex-col bg-[radial-gradient(ellipse_at_top_left,#1c3f56,#0b192a_65%)] p-4 sm:p-6">
          <p className="text-sm font-semibold text-sun-bright">
            Interactive example
          </p>
          <h2 id="illustrative-sample-title" className="mt-1 text-2xl font-semibold text-ink sm:text-3xl">
            Try a sample roof
          </h2>
          <p className="mt-1 text-sm leading-5 text-ink-muted">Change the layout. No address needed.</p>
          <div className="mx-auto my-auto w-full max-w-[24rem]">
            <SampleRoofDrawing count={count} />
          </div>
          <div className="flex items-baseline justify-between gap-2 text-base font-semibold tabular-nums">
            <span>{count} panels</span>
            <span className="text-sky-200">{estimate.systemKw.toFixed(1)} kW</span>
          </div>
          <div className="mt-1.5 flex items-center gap-3">
            <button type="button" aria-label="Remove one sample panel" className={stepButton}
              disabled={count <= SAMPLE_ROOF.min} onClick={() => changeCount(count - 1)}>
              <Minus aria-hidden size={18} />
            </button>
            <input id="sample-panels" aria-label="Sample panel count" type="range" min={SAMPLE_ROOF.min} max={SAMPLE_ROOF.max}
              step={1} value={count} aria-valuetext={`${count} panels, ${estimate.systemKw.toFixed(1)} kilowatts`}
              onChange={event => changeCount(event.currentTarget.valueAsNumber)}
              className="h-11 w-full min-w-0 cursor-pointer accent-sun" />
            <button type="button" aria-label="Add one sample panel" className={stepButton}
              disabled={count >= SAMPLE_ROOF.max} onClick={() => changeCount(count + 1)}>
              <Plus aria-hidden size={18} />
            </button>
          </div>
        </div>
        <div className="flex flex-col justify-center gap-3 p-4 sm:gap-4 sm:p-6">
          <label className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm font-semibold text-ink">
            Sample monthly bill
            <select value={bill} onChange={event => { markTried(); setBill(Number(event.target.value)); }}
              className="field-input min-h-11 w-auto min-w-24 font-semibold">
              {SAMPLE_ROOF.bills.map(amount => <option key={amount} value={amount}>{money.format(amount)}</option>)}
            </select>
          </label>
          <div role="status" aria-atomic="true">
            <p className="text-sm text-ink-muted">Electric bill after solar</p>
            <p className="mt-1 text-4xl font-semibold tabular-nums text-ink">
              {money.format(estimate.afterBill)}<span className="text-base font-medium text-ink-muted"> / month</span>
            </p>
            <p className="mt-1 text-sm font-semibold text-sky-200">
              {money.format(estimate.annualSavings)} less per year before system costs
            </p>
            <p className="mt-2 text-sm leading-5 text-ink-muted">
              {estimate.capped
                ? `The bill has reached the ${money.format(plan.fixed)} fixed charge. More panels won’t reduce it further in this example.`
                : `The panels generate an estimated ${estimate.annualKwh.toLocaleString("en-US")} kWh per year. A ${money.format(plan.fixed)} monthly charge stays on the bill.`}
            </p>
          </div>
          <details className="border-t border-ridge text-sm leading-6 text-ink-muted">
            <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-ink">How this example works</summary>
            <p>
              Each {STANDARD_PANEL_WATTS} W panel is assigned {SAMPLE_ROOF.dcKwhPerPanel} kWh a year before losses.
              We count {Math.round(AC_OUTPUT_FACTOR * 100)}% as usable electricity, or {estimate.annualKwh.toLocaleString("en-US")} kWh for this layout.
            </p>
            <p className="mt-2">
              Up to {Math.round(plan.directShare * 100)}% is used at home at {(plan.retail * 100).toLocaleString("en-US")} cents/kWh.
              The rest earns {(plan.exportRate * 100).toLocaleString("en-US")} cents/kWh in export credits, limited to the bill above fixed charges.
              Monthly amounts are rounded.
            </p>
          </details>
          <p className="text-xs leading-5 text-ink-muted">
            Fictional home, not a quote. Your roof, shade and utility plan will change the result. This demo won&rsquo;t change your estimate.
          </p>
        </div>
      </div>
    </section>
  );
}

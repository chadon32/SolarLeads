"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { checkLayoutCosts, type LayoutInputs } from "@/lib/layout-cost-check";
import { PRACTICAL_PANEL_FLOOR } from "@/lib/solar-metrics";

const price = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
type Result = Awaited<ReturnType<typeof checkLayoutCosts>>;

export function LayoutCostCheck({ input, currentCount, currentNet, onApply }: {
  input: LayoutInputs;
  currentCount: number;
  currentNet: number;
  onApply: (count: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Result>();
  const { analysis, batteryCost, inverterCostAdderPerWatt, monthlyBill, selectedPanel } = input;
  useEffect(() => {
    if (!open || result !== undefined) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      checkLayoutCosts({ analysis, batteryCost, inverterCostAdderPerWatt, monthlyBill, selectedPanel }, controller.signal)
        .then((next) => { if (!controller.signal.aborted) setResult(next); })
        .catch(() => { if (!controller.signal.aborted) setResult(null); });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, result, analysis, batteryCost, inverterCostAdderPerWatt, monthlyBill, selectedPanel]);
  const best = result?.best;
  const full = result?.full;

  return (
    <div className="mt-2 rounded-control border border-ridge bg-night/30">
      <button type="button" aria-expanded={open} aria-controls="layout-cost-results"
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm font-semibold text-sun">
        Compare panel counts
        <ChevronDown aria-hidden className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      <div id="layout-cost-results" hidden={!open} className="px-3 pb-3 text-sm leading-6 text-ink-muted">
        <div aria-live="polite">
          {open && result === undefined ? <p>Comparing layouts on this roof…</p> : null}
          {result === null ? <p>Not enough production data to compare these layouts. Your selection hasn&rsquo;t changed.</p> : null}
          {best && full && result ? (
            <>
              <p className="text-base font-semibold text-ink">
                {best.net <= 0 ? "No 20-year cash gain in the layouts checked"
                  : currentNet > best.net ? "Your current layout beats the range checked"
                    : `${best.panels} panels: ${price.format(best.net)} estimated 20-year net savings`}
              </p>
              <p className="mt-1">
                {best.net <= 0 ? `At ${best.panels} panels the smallest gap to break even is ${price.format(-best.net)}.`
                  : currentCount === best.panels ? "You’re using the strongest cash result we found."
                    : currentNet < best.net ? `That’s ${price.format(best.net - currentNet)} more over 20 years than your ${currentCount}-panel layout.`
                      : currentNet === best.net ? "Your selection has the same estimated net result." : "There’s no modeled advantage to changing your selection."}
              </p>
              {best.panels < full.panels && currentNet <= best.net ? (
                <p className="mt-2 border-t border-ridge pt-2">
                  Filling the roof ({full.panels} panels) costs {price.format(full.cash - best.cash)} more up front
                  {full.annualSavings === best.annualSavings ? " without increasing bill savings." :
                    ` for ${price.format(Math.abs(full.annualSavings - best.annualSavings))} ${full.annualSavings > best.annualSavings ? "more" : "less"} in yearly bill savings.`}
                </p>
              ) : null}
              <p className="mt-2 text-xs leading-5">
                Checked {result.checked} {result.sampled ? "sampled " : ""}sizes ({PRACTICAL_PANEL_FLOOR} to {full.panels} panels)
                with your bill and equipment. Flat annual savings less cash cost, without financing, maintenance, degradation or discounting.
              </p>
            </>
          ) : null}
        </div>
        {best && best.net > 0 && best.net > currentNet && best.panels !== currentCount ? (
          <button type="button" onClick={() => onApply(best.panels)}
            className="mt-3 min-h-11 w-full rounded-control bg-sun px-3 py-2 font-semibold text-night">
            Try {best.panels} panels
          </button>
        ) : null}
      </div>
    </div>
  );
}

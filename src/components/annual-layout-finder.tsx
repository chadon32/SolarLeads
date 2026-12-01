import { useEffect, useRef, useState } from "react";
import type { AnnualLayoutResult } from "@/lib/annual-usage-match";
import type { AnnualLayoutJob } from "@/workers/annual-layout.worker";

type State = AnnualLayoutResult | { kind: "running" | "unavailable" };
const actionClass = "inline-flex min-h-11 items-center rounded-full border border-ridge px-4 text-sm font-semibold text-ink hover:border-sky-200";

export function AnnualLayoutFinder({ analysis, panel, maximum, usageKwh, currentCount, onApply }: AnnualLayoutJob & {
  currentCount: number; onApply?: (count: number) => void;
}) {
  const [run, setRun] = useState<{ roof: typeof analysis; state: State } | null>(null);
  const state = run?.roof === analysis ? run.state : null;
  const running = state?.kind === "running";
  const findButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!running) return;
    let worker: Worker | undefined;
    let active = true;
    const finish = (state: State) => {
      if (!active) return;
      active = false;
      window.clearTimeout(timer);
      worker?.terminate();
      setRun({ roof: analysis, state });
    };
    const timer = window.setTimeout(() => finish({ kind: "unavailable" }), 15_000);
    try {
      worker = new Worker(new URL("../workers/annual-layout.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = (event: MessageEvent<AnnualLayoutResult>) => finish(event.data);
      worker.onmessageerror = worker.onerror = () => finish({ kind: "unavailable" });
      worker.postMessage({ analysis, panel, maximum, usageKwh } satisfies AnnualLayoutJob);
    } catch { finish({ kind: "unavailable" }); }
    return () => { active = false; window.clearTimeout(timer); worker?.terminate(); };
  }, [running, analysis, panel, maximum, usageKwh]);

  return <div className="mt-4 border-t border-ridge pt-3">
    <p className="mb-2 text-sm text-ink-muted">How many panels could cover your annual use? Check counts from one panel up without changing your estimate.</p>
    <button ref={findButton} className={actionClass} type="button" onClick={() => setRun(state && state.kind !== "unavailable" ? null : { roof: analysis, state: { kind: "running" } })}>
      {running ? "Cancel layout search" : state?.kind === "unavailable" ? "Retry layout search" : state ? "Dismiss layout result" : "Find a matching layout"}
    </button>
    <p role="status" aria-atomic="true" className="mt-2 text-sm font-semibold text-sky-100">
      {running ? "Checking modeled layouts on this device..." : state?.kind === "match" ?
        `${state.missing ? "First match with available output data" : "Smallest modeled match"}: ${state.count} ${state.count === 1 ? "panel" : "panels"}, about ${state.acKwh.toLocaleString("en-US")} kWh AC per year.` +
        (currentCount === state.count ? " Your current layout already uses this count." : "") :
        state?.kind === "shortfall" ? "No modeled panel count on this roof reaches your annual use with this module." :
        state?.kind === "incomplete" ? "There is not enough modeled output data to identify a match." :
        state?.kind === "unavailable" ? "The search could not finish. Your current layout is unchanged. You can still compare the roof maximum." : ""}
    </p>
    {onApply && state?.kind === "match" && currentCount !== state.count &&
      <button className={actionClass + " mt-2"} type="button" onClick={() => { onApply(state.count); findButton.current?.focus({ preventScroll: true }); }}>Try this {state.count}-panel layout</button>}
  </div>;
}

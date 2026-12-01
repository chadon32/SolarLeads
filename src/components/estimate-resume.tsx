"use client";

import { useEffect, useState } from "react";
import { formatDisplayAddress } from "@/lib/address-format";
import { readEstimate, RESUME_KEY, RESUME_TTL, sameRoof, saveEstimate, type EstimateSetup, type SavedEstimate } from "@/lib/estimate-resume";

const secondary = "min-h-11 rounded-full px-3 text-sm font-semibold text-sky-200 underline-offset-4 hover:underline focus-visible:outline-2";

export function EstimateResume({ setup, onResume }: {
  setup?: EstimateSetup;
  onResume?: (saved: SavedEstimate) => void;
}) {
  const [saved, setSaved] = useState<SavedEstimate | null>(null);
  const [ready, setReady] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState("");
  const stamp = saved?.savedAt;
  useEffect(() => {
    const refresh = () => {
      try { setSaved(readEstimate(window.localStorage)); } catch { setSaved(null); }
      setRevealed(false);
      setNotice("");
      setReady(true);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === RESUME_KEY) refresh();
    };
    const frame = requestAnimationFrame(refresh);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", refresh);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  useEffect(() => {
    if (!stamp) return;
    const timer = window.setTimeout(() => {
      try { setSaved(readEstimate(window.localStorage)); } catch { setSaved(null); }
      setRevealed(false);
      setNotice("");
    }, Math.max(0, Date.parse(stamp) + RESUME_TTL - Date.now()));
    return () => clearTimeout(timer);
  }, [stamp]);

  function act(action: "save" | "resume" | "forget" | "reveal") {
    try {
      const store = window.localStorage;
      const current = readEstimate(store);
      if (current?.savedAt !== saved?.savedAt || current?.address !== saved?.address) {
        setSaved(current);
        setRevealed(false);
        setNotice(current ? "The saved estimate changed. Review it before continuing." : "That saved estimate is no longer available.");
        return;
      }
      if (action === "save" && setup) {
        setSaved(saveEstimate(store, setup));
        setRevealed(false);
        setNotice("Saved. Return to this website in the same browser to continue.");
      } else if (action === "forget") {
        store.removeItem(RESUME_KEY);
        setSaved(null);
        setRevealed(false);
        setNotice("Saved estimate removed from this browser.");
      } else if (action === "resume" && current) {
        onResume?.(current);
      } else if (action === "reveal" && current) {
        setRevealed(!revealed);
      }
    } catch {
      setNotice("This browser could not access the saved estimate. You can still use the calculator.");
    }
  }

  if (!setup && !saved && !notice) return null;
  const replacing = Boolean(setup && saved && !sameRoof(setup.address, saved.address));
  return (
    <section aria-label="Save and resume estimate" className="print-static-ui mt-4 rounded-card border border-ridge bg-night/80 px-4 py-3 text-left">
      {setup || saved ? <>
        <h2 className="text-sm font-semibold text-ink">{setup ? "Pick up later" : "Continue where you left off"}</h2>
        <p className="mt-1 text-sm leading-6 text-ink-muted">{setup
          ? "Save this address, bill and equipment choices for 48 hours in this browser. Use this on a device you trust."
          : "One estimate is saved in this browser. Its address stays hidden here unless you show it."}</p>
        {replacing ? <p className="mt-1 text-sm text-amber-100">Saving this roof will replace the other saved property.</p> : null}
        {saved ? <p className="mt-1 text-sm text-ink-muted">Available until <time dateTime={new Date(Date.parse(saved.savedAt) + RESUME_TTL).toISOString()}>{new Date(Date.parse(saved.savedAt) + RESUME_TTL).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</time>.</p> : null}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
          <button type="button" disabled={!ready} className="btn min-h-11 border border-sky-200/30 px-4 text-sm font-semibold text-ink" onClick={() => act(setup ? "save" : "resume")}>
            {setup ? replacing ? "Replace saved estimate" : saved ? "Update saved estimate" : "Save for later" : "Continue my estimate"}
          </button>
          {saved ? <>
            <button type="button" className={secondary} aria-expanded={revealed} onClick={() => act("reveal")}>{revealed ? "Hide address" : "Show saved address"}</button>
            <button type="button" className={secondary} onClick={() => act("forget")}>Forget saved estimate</button>
          </> : null}
        </div>
        {revealed && saved ? <p className="mt-1 break-words text-sm text-ink">{formatDisplayAddress(saved.address)}</p> : null}
      </> : null}
      <p role="status" className="text-sm leading-6 text-ink-muted">{notice}</p>
    </section>
  );
}

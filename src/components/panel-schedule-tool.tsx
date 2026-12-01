"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

export type WorksheetBridge = {
  count: string; size: string;
  onFill: (panels: string, kw: string) => void;
};
const Editor = dynamic(() => import("./panel-schedule-editor"), {
  loading: () => <p className="py-3 text-sm text-ink-muted">Opening the panel calculator...</p>,
});

export function PanelScheduleTool({ worksheet }: { worksheet?: WorksheetBridge }) {
  const [used, setUsed] = useState(false);
  return <details className="my-4 rounded-card border border-sky-200/20 bg-sky-200/[0.035] px-4"
    onToggle={event => { if (event.currentTarget.open) setUsed(true); }}>
    <summary className="min-h-12 cursor-pointer py-3 font-semibold text-sky-100">Check the panel count and wattage on a quote</summary>
    <noscript>Multiply the panel count in each group by watts per panel, add the groups, then divide by 1,000 for kW DC. Enable JavaScript to use the interactive check.</noscript>
    {used && <Editor worksheet={worksheet} />}
  </details>;
}

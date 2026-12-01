"use client";

import { useId, useRef, useState } from "react";
import { checkPanelSchedule, MAX_PANEL_GROUPS, type PanelGroup } from "@/lib/panel-schedule";
import type { WorksheetBridge } from "./panel-schedule-tool";

const blankRow = (id: number) => ({ id, count: "", watts: "" });
export default function PanelScheduleEditor({ worksheet }: { worksheet?: WorksheetBridge }) {
  const id = useId();
  const serial = useRef(1);
  const [groups, setGroups] = useState(() => [blankRow(0)]);
  const [quote, setQuote] = useState("");
  const [notice, setNotice] = useState("");
  const quotedSize = worksheet ? worksheet.size : quote;
  const result = checkPanelSchedule(groups, quotedSize);
  const needCount = worksheet && !worksheet.count.trim(), needSize = worksheet && !worksheet.size.trim();
  const focusCount = (key: number) => requestAnimationFrame(() => document.getElementById(id + "-count-" + key)?.focus());
  function change(key: number, field: keyof PanelGroup, value: string) {
    setNotice("");
    setGroups(current => current.map(row => row.id === key ? { ...row, [field]: value } : row));
  }
  return <div role="group" aria-label="Panel schedule calculator" className="space-y-3 pb-4 text-sm">
    <p className="leading-6 text-ink-muted">From the equipment list, enter one row per panel wattage. Multiply panels by watts and divide by 1,000 for kW DC. This checks equipment totals, not annual production or whether the panels fit the roof.</p>
    {groups.map((row, i) => {
      const checked = result.rows[i];
      return <fieldset key={row.id} className="min-w-0 rounded-card border border-white/10 p-3">
        <legend className="px-1 font-semibold text-ink">Panel group {i + 1}</legend>
        <div className="grid grid-cols-2 gap-3">
          {(["count", "watts"] as const).map(field => {
            const invalid = field === "count" ? checked.invalidCount : checked.invalidWatts;
            const input = id + "-" + field + "-" + row.id;
            return <div key={field} className="min-w-0">
              <label htmlFor={input} className="field-label">{field === "count" ? "Number of panels" : "Watts per panel"}</label>
              <input id={input} type="text" inputMode="numeric" autoComplete="off" value={row[field]} maxLength={24}
                placeholder={field === "count" ? "e.g. 12" : "e.g. 400"} className="field-input mt-1 min-h-11 w-full"
                aria-invalid={invalid} aria-describedby={invalid ? input + "-error" : undefined}
                onChange={event => change(row.id, field, event.target.value)} />
              {invalid && <p id={input + "-error"} className="mt-1 text-xs text-amber-100">Use a whole number from 1 to 9,999.</p>}
            </div>;
          })}
        </div>
        {groups.length > 1 && <button type="button" className="min-h-11 text-xs text-sky-100 underline" onClick={() => {
          const next = groups[i + 1] ?? groups[i - 1];
          setGroups(groups.filter(g => g.id !== row.id)); setNotice(""); focusCount(next.id);
        }}>Remove group {i + 1}</button>}
      </fieldset>;
    })}
    <button type="button" disabled={groups.length >= MAX_PANEL_GROUPS} className="btn btn-secondary min-h-11 px-3" onClick={() => {
      const key = serial.current++; setGroups([...groups, blankRow(key)]); setNotice(""); focusCount(key);
    }}>Add another panel group</button>
    {groups.length === MAX_PANEL_GROUPS && <p className="text-ink-muted">Maximum of eight groups. Combine rows that use the same wattage.</p>}
    {worksheet ? <p className="text-ink-muted">Comparing with the proposed DC size from your worksheet: {quotedSize.trim() || "not entered"}{quotedSize.trim() && " kW DC"}.</p>
      : <label className="field-label block">Quoted system size (kW DC, optional)
          <input type="text" inputMode="decimal" autoComplete="off" value={quote} maxLength={24} placeholder="e.g. 8.4"
            className="field-input mt-1 min-h-11 w-full" aria-invalid={result.invalidQuote} aria-describedby={result.invalidQuote ? id + "-kw-error" : undefined}
            onChange={event => setQuote(event.target.value)} />
        </label>}
    {result.invalidQuote && <p id={id + "-kw-error"} className="text-amber-100">Use a DC size above zero and below 1,000,000 kW, with up to three decimal places{worksheet ? " in the worksheet above" : ""}.</p>}
    <div aria-live="polite" aria-atomic="true" className="rounded-card border border-white/10 p-3">
      <p className="font-semibold text-ink">{result.summary ?? "Enter both figures for each panel group you use. Blank groups are ignored."}</p>
      {result.comparison && <p className="mt-1 text-ink-muted">{result.comparison}</p>}
      {worksheet && result.total && worksheet.count.trim() && <p className="mt-1 text-ink-muted">Panel count already in your worksheet: {worksheet.count}. Check it against the total above.</p>}
      {notice && <p className="mt-1 text-sky-100">{notice}</p>}
    </div>
    <div className="flex flex-wrap gap-2">
      {result.text && <a className="btn btn-secondary min-h-11 px-3" download="SolarTelligence-panel-check.txt"
        href={"data:text/plain;charset=utf-8," + encodeURIComponent(result.text)}>Download panel check (.txt)</a>}
      {worksheet && result.total && !result.invalidQuote && (needCount || needSize) &&
        <button type="button" className="btn btn-secondary min-h-11 px-3" onClick={() => {
          if (!result.total) return;
          worksheet.onFill(String(result.total.panels), String(result.total.watts / 1000));
          setNotice("Filled the missing worksheet " + (needCount && needSize ? "panel count and DC size." : needCount ? "panel count." : "DC size."));
        }}>Fill missing worksheet values</button>}
      {(groups.length > 1 || groups.some(row => row.count || row.watts) || quote) && <button type="button"
        className="btn btn-secondary min-h-11 px-3" onClick={() => {
          const key = serial.current++; setGroups([blankRow(key)]); setQuote(""); setNotice("Panel check cleared."); focusCount(key);
        }}>Clear panel check</button>}
    </div>
    <p className="text-xs leading-5 text-ink-dim">Your numbers stay on this page and clear on refresh.{worksheet ? " Filling the worksheet never overwrites a figure you entered." : ""}</p>
  </div>;
}

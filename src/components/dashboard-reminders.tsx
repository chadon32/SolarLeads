"use client";

import { useMemo, useState } from "react";
import type { DashboardCrmLead } from "./dashboard-crm";
import { eligibleForReminder, fromPhoenixInput, reminderAgenda, reminderLabel, reminderPreset, toPhoenixInput, type ReminderCandidate } from "@/lib/lead-reminder";
import { formatName } from "@/lib/name-format";
import { reminderCalendarItems } from "@/lib/reminder-calendar";
import { reportReference } from "@/lib/report-reference";
import { ReminderCalendarDownload } from "./reminder-calendar-download";
import { useClientReady } from "@/lib/use-client-ready";

export function ReminderAgenda({ leads, asOf, onOpen }: {
  leads: DashboardCrmLead[]; asOf: string; onOpen: (id: string) => void;
}) {
  const items = reminderAgenda(leads, asOf);
  const ready = useClientReady();
  const upcoming = useMemo(() => reminderCalendarItems(leads, asOf), [leads, asOf]);
  const available = !leads.length || leads.some(lead => lead.nextFollowUpAt !== undefined);
  const row = ({ lead, at, group }: (typeof items)[number]) => (
    <li key={lead.id} className="border-t border-ridge">
      <button type="button" disabled={!ready} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 py-3 text-left" onClick={() => onOpen(lead.id)}>
        <strong className="text-sm text-ink">{formatName(lead.name) || "Homeowner"}</strong>
        <span className="text-sm text-ink-muted">{group} · <time dateTime={at}>{reminderLabel(at)}</time></span>
      </button>
    </li>
  );
  return <section className="crm-panel" aria-labelledby="manual-reminder-heading">
    <div className="crm-panel-heading"><div>
      <h2 id="manual-reminder-heading">Follow-up reminders</h2>
      <p>Your work list across all loaded open, opted-in leads, regardless of submission period. Times are in Phoenix, as of the last refresh. No messages are sent.</p>
    </div></div>
    {!available ? <p>Reminder dates are unavailable for these records.</p> : !items.length ? <p>No reminders scheduled. Open an eligible lead to set one.</p> : <>
      <ul>{items.slice(0, 5).map(row)}</ul>
      {items.length > 5 && <details className="crm-chart-data"><summary>View {items.length - 5} more</summary><ul>{items.slice(5).map(row)}</ul></details>}
      <div className="mt-4 border-t border-ridge pt-3">
        {upcoming.length ? <>
          <ReminderCalendarDownload items={upcoming} filename="SolarTelligence-weekly-reminders.ics" label={`Download next 7 days (.ics) · ${upcoming.length}`} />
          <p className="mt-2 text-sm text-ink-muted">From the last dashboard refresh. Times and report IDs only. Imported copies do not sync when reminders change.</p>
        </> : <p className="text-sm text-ink-muted">No upcoming reminders in the next 7 days as of the last refresh.</p>}
      </div>
    </>}
  </section>;
}

export function ReminderEditor({ lead, onSaved }: {
  lead: ReminderCandidate; onSaved: (id: string, at: string | null, updatedAt: string) => void;
}) {
  const [draft, setDraft] = useState(() => toPhoenixInput(lead.nextFollowUpAt));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const { id, status, nextFollowUpAt, contact: { request } } = lead;
  const calendarItems = useMemo(() => reminderCalendarItems([{ id, status, nextFollowUpAt, contact: { request } }]), [id, status, nextFollowUpAt, request]);
  if (!eligibleForReminder(lead)) return null;
  const saved = lead.nextFollowUpAt;
  function chooseTime(value: string) {
    setDraft(value);
    setError("");
    setNotice("");
  }
  async function save(clear: boolean) {
    if (busy || saved === undefined) return;
    const at = clear ? null : fromPhoenixInput(draft);
    setNotice("");
    setError("");
    if (!clear && (!at || Date.parse(at) <= Date.now())) {
      setError("Choose a future date and time in Phoenix.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/leads/reminder", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ leadId: lead.id, expected: saved, at }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not save the reminder.");
      onSaved(lead.id, result.at, result.updatedAt);
      setDraft(toPhoenixInput(result.at));
      setNotice(clear ? "Reminder cleared." : "Reminder saved.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not confirm the save. Refresh the dashboard to check.");
    } finally { setBusy(false); }
  }
  return <section aria-labelledby="lead-reminder-heading" className="mt-5 rounded-card border border-ridge p-4">
    <h3 id="lead-reminder-heading" className="text-base font-semibold text-ink">Next follow-up reminder</h3>
    <p className="mt-1 text-sm text-ink-muted">For your team only. This does not book an appointment, send a message, or change the lead stage.</p>
    {saved === undefined ? <p className="mt-2 text-sm">Reminder storage is unavailable for this record.</p> : <>
      <p className="my-3 text-sm">{saved ? "Scheduled: " + reminderLabel(saved) + " (Phoenix)" : "No reminder scheduled."}</p>
      <label htmlFor="lead-reminder-time" className="block text-sm font-semibold">Reminder time (Phoenix)</label>
      <input id="lead-reminder-time" type="datetime-local" className="mt-1 min-h-11 max-w-full rounded-card border border-ridge bg-night px-3 text-ink"
        value={draft} disabled={busy} onChange={e => chooseTime(e.target.value)} />
      <div role="group" aria-label="Suggested reminder times" className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={busy} className="min-h-11 px-2 text-sm text-sky-200 underline" onClick={() => chooseTime(reminderPreset("hour", new Date()))}>In one hour</button>
        <button type="button" disabled={busy} className="min-h-11 px-2 text-sm text-sky-200 underline" onClick={() => chooseTime(reminderPreset("weekday", new Date()))}>Next weekday at 9 AM</button>
      </div>
      <div className="my-2 flex flex-wrap gap-2">
        <button className="crm-button crm-button-secondary" type="button" disabled={busy || draft === toPhoenixInput(saved)} onClick={() => void save(false)}>Save reminder</button>
        {saved && <button type="button" className="crm-button crm-button-secondary" disabled={busy} onClick={() => void save(true)}>Clear reminder</button>}
      </div>
      <p role="status" className="text-sm text-ink-muted">{busy ? "Saving reminder…" : notice}</p>
      {calendarItems.length > 0 && !busy && (draft === toPhoenixInput(saved) ? <div className="mt-3">
        <ReminderCalendarDownload items={calendarItems} filename="SolarTelligence-follow-up.ics" label="Download saved reminder (.ics)" />
        <p className="mt-2 text-xs leading-5 text-ink-muted">Includes the saved time and report ID {reportReference(id)}, not homeowner details. Update your calendar separately if you change or clear the reminder.</p>
      </div> : <p className="mt-2 text-sm text-ink-muted">Save your changes before downloading the updated reminder.</p>)}
      {error && <p role="alert" className="text-sm text-amber-100">{error}</p>}
    </>}
  </section>;
}

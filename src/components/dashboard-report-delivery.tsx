"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { DashboardCrmLead } from "./dashboard-crm";
import { DELIVERY_LABELS, retryableReportDelivery } from "@/lib/report-delivery-queue";
import { reportReference } from "@/lib/report-reference";
import { useClientReady } from "@/lib/use-client-ready";

export function ReportDeliveryQueue({ leads, onOpen }: { leads: DashboardCrmLead[]; onOpen: (id: string) => void }) {
  const [bucket, setBucket] = useState("attention");
  const ready = useClientReady();
  const eligible = leads.filter(lead => lead.status !== "test-lead");
  const state = (lead: DashboardCrmLead) => lead.reportDelivery ?? "unknown";
  const groups = {
    attention: eligible.filter(lead => retryableReportDelivery(state(lead))),
    review: eligible.filter(lead => state(lead) === "review" || state(lead) === "sending"),
    unknown: eligible.filter(lead => state(lead) === "unknown"),
  };
  const rows = groups[bucket as keyof typeof groups];
  const row = (lead: DashboardCrmLead) => <li key={lead.id} className="border-t border-ridge">
    <button type="button" disabled={!ready} className="flex min-h-12 w-full flex-wrap items-center justify-between gap-2 py-3 text-left" onClick={() => onOpen(lead.id)}>
      <strong className="text-sm text-ink">{lead.name || "Homeowner"}</strong>
      <span className="text-sm text-ink-muted">{DELIVERY_LABELS[state(lead)]} · ID {reportReference(lead.id) ?? "unavailable"}</span>
    </button>
  </li>;
  return <section className="crm-panel" aria-labelledby="report-delivery-queue-heading">
    <div className="crm-panel-heading"><div>
      <h2 id="report-delivery-queue-heading">Report email delivery</h2>
      <p>Original homeowner reports, not sales follow-ups. Counts cover loaded records in the selected period and exclude test leads.</p>
    </div></div>
    <label className="grid gap-1 text-sm font-semibold text-ink">Delivery work list
      <select disabled={!ready} value={bucket} onChange={event => setBucket(event.target.value)} className="min-h-11 max-w-full rounded-control border border-ridge bg-night px-3">
        <option value="attention">Failed or not sent ({groups.attention.length})</option>
        <option value="review">Uncertain or in progress ({groups.review.length})</option>
        <option value="unknown">No delivery record ({groups.unknown.length})</option>
      </select>
    </label>
    <p className="my-3 text-sm text-ink-muted">{eligible.length - groups.attention.length - groups.review.length - groups.unknown.length} accepted by the email provider. Acceptance does not confirm inbox delivery.</p>
    {!rows.length ? <p>No matching reports in this work list.</p> : <>
      <ul>{rows.slice(0, 5).map(row)}</ul>
      {rows.length > 5 && <details key={bucket} className="crm-chart-data"><summary>View {rows.length - 5} more reports</summary><ul>{rows.slice(5).map(row)}</ul></details>}
    </>}
  </section>;
}

export function ReportDeliveryDetail({ lead, onAccepted }: { lead: DashboardCrmLead; onAccepted: (id: string) => void }) {
  const router = useRouter();
  const ready = useClientReady();
  const [confirm, setConfirm] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [notice, setNotice] = useState("");
  const started = useRef(false);
  const delivery = lead.reportDelivery ?? "unknown";
  const isTest = lead.status === "test-lead";
  const canSend = !isTest && retryableReportDelivery(delivery) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email);
  async function retry() {
    if (!canSend || !confirm || started.current) return;
    started.current = true;
    setAttempted(true);
    setConfirm(false);
    setNotice("Requesting one report email...");
    try {
      const response = await fetch("/api/report/email", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead.id, expectedEmail: lead.email }), signal: AbortSignal.timeout(30_000),
      });
      const result = await response.json();
      if (!response.ok || result?.leadId !== lead.id || result?.delivery !== "accepted") {
        setNotice((typeof result?.message === "string" ? result.message + " " : "") + "Refresh the dashboard to check the saved status.");
      } else {
        onAccepted(lead.id);
        setNotice("The provider accepted the report email. Inbox delivery is not confirmed.");
      }
    } catch {
      setNotice("The result could not be confirmed. Check the provider and refresh the dashboard before taking further action.");
    } finally {
      router.refresh();
    }
  }
  return <section className="mt-5 rounded-card border border-ridge p-4" aria-labelledby="lead-report-delivery-heading">
    <h3 id="lead-report-delivery-heading" className="text-base font-semibold text-ink">Homeowner report email</h3>
    <p className="mt-2 text-sm font-semibold text-ink">{DELIVERY_LABELS[delivery]}</p>
    <p className="mt-1 text-sm leading-6 text-ink-muted">{isTest ? "Email sending is disabled for test leads."
      : delivery === "accepted" ? "Provider acceptance does not confirm inbox delivery."
      : delivery === "sending" || delivery === "review" ? "Verify the original attempt with the email provider before doing anything else. No retry is available here."
      : delivery === "unknown" ? "There is not enough saved evidence to retry this email."
      : canSend ? "You can retry the requested report. This does not request installer contact or send a sales message."
      : "There is no usable saved email address for a retry."}</p>
    {canSend && !attempted && (confirm ? <div role="group" aria-label="Confirm report email" className="mt-3 grid gap-2">
      <p className="text-sm text-ink [overflow-wrap:anywhere]">Send one report email to <strong>{lead.email}</strong>?</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="crm-button crm-button-secondary" onClick={() => setConfirm(false)}>Cancel</button>
        <button type="button" className="crm-button crm-button-secondary" onClick={() => void retry()}>Confirm send report email</button>
      </div>
    </div> : <button type="button" disabled={!ready} className="crm-button crm-button-secondary mt-3" onClick={() => setConfirm(true)}>Review report email retry</button>)}
    <p role="status" className="mt-2 text-sm text-ink-muted empty:hidden">{notice}</p>
  </section>;
}

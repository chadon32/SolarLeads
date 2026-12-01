"use client";

import { useState } from "react";
import { REPORT_SUPPORT_EMAIL } from "@/lib/brand";
import { reportHelpDraft } from "@/lib/report-reference";
import type { ReportEmailDeliveryStatus } from "@/lib/report-email-status";

const guidance: Record<ReportEmailDeliveryStatus, string> = {
  sent: "Search your inbox and spam folder for Solartelligence. If the address below is wrong, ask for help rather than submitting again.",
  unconfirmed: "The email may still arrive. Check your inbox and spam folder before requesting help.",
  failed: "The report was saved, but the email did not send. Use the PDF if available, or ask for delivery help.",
  unavailable: "This receipt has no email confirmation. You can use the PDF if available, or ask for delivery help.",
};

export function ReportDeliveryHelp({ reference, email, status }: {
  reference: string | null; email?: string; status: ReportEmailDeliveryStatus;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const draft = reportHelpDraft(reference);
  return <details className="mt-4 min-w-0 rounded-card border border-ridge bg-night/50 px-4">
    <summary className="min-h-12 cursor-pointer py-3 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-sky-200">
      Help finding my report email
    </summary>
    <div className="grid gap-3 border-t border-ridge py-4 text-sm leading-6 text-ink-muted">
      <p>{guidance[status]}</p>
      <dl className="grid gap-2">
        {typeof email === "string" && email.trim() && <div>
          <dt className="text-xs font-semibold">Email entered</dt>
          <dd className="text-ink [overflow-wrap:anywhere]">{email.trim()}</dd>
        </div>}
        {reference && <div>
          <dt className="text-xs font-semibold">Report ID</dt>
          <dd className="select-all font-mono text-ink">{reference}</dd>
        </div>}
      </dl>
      <p>Email <span className="text-ink [overflow-wrap:anywhere]">{REPORT_SUPPORT_EMAIL}</span> from the address you used if possible. The draft does not include your private link, home address, or bill.</p>
      <div className="flex flex-wrap gap-2">
        <a className="btn btn-secondary min-h-11 px-4 py-2" href={draft.href}>Draft support email</a>
        <button className="min-h-11 px-2 font-semibold text-sky-200 underline underline-offset-4" type="button"
          onClick={async () => {
            try { await navigator.clipboard.writeText(draft.body); setCopy("copied"); }
            catch { setCopy("manual"); }
          }}>Copy support message</button>
      </div>
      {copy === "manual" && <label className="grid gap-1">
        Select and copy this message:
        <textarea className="w-full rounded-control border border-ridge bg-night p-2 text-ink" readOnly
          value={draft.body} onFocus={e => e.currentTarget.select()} rows={3} />
      </label>}
      <p role="status" className="empty:hidden">{copy === "copied" ? "Support message copied. Nothing was sent." : copy === "manual" ? "Clipboard unavailable. You can copy the text above." : ""}</p>
    </div>
  </details>;
}

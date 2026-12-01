import { ArrowRight } from "lucide-react";
import type { DashboardCrmLead } from "./dashboard-crm";
import { firstResponseRequests } from "@/lib/first-response";
import { formatName } from "@/lib/name-format";

const submittedDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "America/Phoenix",
});

export function DashboardFirstResponse({ leads, onSelect }: {
  leads: DashboardCrmLead[]; onSelect: (id: string) => void;
}) {
  const requests = firstResponseRequests(leads);
  function row(lead: DashboardCrmLead) {
    const { preferredMethod, callbackTime } = lead.contact;
    const date = Date.parse(lead.createdAt);
    return (
      <li key={lead.id} className="border-t border-ridge">
        <button type="button" onClick={() => onSelect(lead.id)}
          className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left">
          <span className="min-w-0">
            <strong className="block break-words text-sm text-ink">{formatName(lead.name) || "Homeowner"}</strong>
            <span className="block text-xs text-ink-muted">
              {preferredMethod === "Phone" ? `Phone${callbackTime ? " / " + callbackTime : ""}` : preferredMethod ?? "Contact preference unavailable"}
              {" · "}{Number.isFinite(date) ? `Submitted ${submittedDate.format(date)}` : "Submission date unavailable"}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-sky-200">Review <ArrowRight size={15} aria-hidden="true" /></span>
        </button>
      </li>
    );
  }
  return (
    <section className="crm-panel" aria-labelledby="crm-first-response">
      <div className="crm-panel-heading">
        <div>
          <h2 id="crm-first-response">First-response inbox</h2>
          <p>Opted-in leads marked New or Quote Requested in this period, oldest first. Move a lead to Contacted after you reach out.</p>
        </div>
        <span className="crm-chart-total">{requests.length}<small>to review</small></span>
      </div>
      {requests.length ? <ul>{requests.slice(0, 3).map(row)}</ul> :
        <p className="text-sm text-ink-muted">No new installer requests in this period. Report-only leads do not need outreach.</p>}
      {requests.length > 3 && (
        <details className="crm-chart-data">
          <summary>View {requests.length - 3} more {requests.length === 4 ? "request" : "requests"}</summary>
          <ul>{requests.slice(3).map(row)}</ul>
        </details>
      )}
    </section>
  );
}

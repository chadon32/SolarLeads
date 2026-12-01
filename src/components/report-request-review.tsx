import { formatName } from "@/lib/name-format";
import { readWholeMonthlyBill } from "@/lib/bill-average";

type ReviewValues = {
  name: string; email: string; address: string; monthlyBill: string;
  installerContactConsent: boolean; preferredContactMethod: string;
  phone: string; bestTimeToContact: string; ownsHome: string; solarTimeline: string; notes: string;
};

type BillStatus = "idle" | "uploading" | "uploaded" | "error" | "unavailable";

function attachmentSummary(status: BillStatus, attached: boolean, filename?: string) {
  if (status === "uploaded" && attached) return filename || "Bill attached";
  if (status === "uploading") return "Uploading. Wait for it to finish, or remove the bill.";
  if (status === "error" || status === "unavailable") return "Not attached. You can send the report without a file.";
  return "No bill attached";
}

function ReviewRow({ title, value, edit, target }: { title: string; value: string; edit: string; target: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-t border-ridge py-2">
      <dt className="col-start-1 text-xs font-semibold text-ink-muted">{title}</dt>
      <dd className="col-start-1 whitespace-pre-line text-sm leading-6 text-ink [overflow-wrap:anywhere]">{value}</dd>
      <dd className="col-start-2 row-start-1 row-end-3">
        <button type="button"
          onClick={() => {
            const field = document.getElementById(target);
            const parent = field?.closest("details");
            if (parent) parent.open = true;
            field?.focus({ preventScroll: true });
            field?.scrollIntoView({ block: "center", behavior: "instant" });
          }}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded text-sm font-semibold text-sky-200 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-sky-200">
          Edit<span className="sr-only"> {edit}</span>
        </button>
      </dd>
    </div>
  );
}

export function ReportRequestReview({ values: v, exactBill, billStatus, attached, filename }: {
  values: ReviewValues; exactBill: boolean; billStatus: BillStatus; attached: boolean; filename?: string;
}) {
  const amount = readWholeMonthlyBill(v.monthlyBill);
  const email = v.email.trim();
  const followUp = !v.installerContactConsent ? "Report only. No installer follow-up requested."
    : v.preferredContactMethod === "Phone" ? ["Phone", v.phone || "No number entered", v.bestTimeToContact || "No callback time selected"].join(" / ")
    : v.preferredContactMethod === "Email" ? "By email: " + (email || "No email entered")
    : "Installer follow-up requested. Choose a contact method.";
  return (
    <details className="mt-5 min-w-0 rounded-card border border-ridge bg-night/50 px-4">
      <summary className="min-h-12 cursor-pointer py-3 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-sky-200">
        Review my report request
      </summary>
      <p className="pb-3 text-sm leading-6 text-ink-muted">Check your details before sending. Opening this review does not request a report.</p>
      <dl className="pb-2">
        <ReviewRow title="Prepared for" value={formatName(v.name) || "No name entered"} edit="recipient name" target="lead-name" />
        <ReviewRow title="Report goes to" value={email || "No email entered"} edit="delivery email" target="lead-email" />
        <ReviewRow title="Property" value={v.address.trim() || "No address entered"} edit="property address" target="lead-address" />
        <ReviewRow title="Bill used for this estimate" value={amount !== null ? "$" + amount.toLocaleString("en-US") + " per month" : "No valid bill amount entered"} edit={exactBill ? "exact bill amount" : "monthly bill range"} target={exactBill ? "lead-exact-monthly-amount" : "lead-average-monthly-electric-bill"} />
        <ReviewRow title="Bill attachment" value={attachmentSummary(billStatus, attached, filename)} edit="bill attachment" target="utility-bill-upload" />
        <ReviewRow title="Installer contact" value={followUp} edit="installer follow-up" target={v.installerContactConsent ? "lead-preferred-contact-method" : "lead-installer-consent"} />
        {v.installerContactConsent && <>
          <ReviewRow title="Home ownership" value={v.ownsHome || "Not selected"} edit="ownership choice" target="lead-owns-home-or-rents" />
          <ReviewRow title="Timing" value={v.solarTimeline || "Not selected"} edit="project timeline" target="lead-solar-timeline" />
          {v.notes.trim() && <ReviewRow title="Your installer note" value={v.notes.trim()} edit="installer note" target="lead-installer-question" />}
        </>}
      </dl>
    </details>
  );
}

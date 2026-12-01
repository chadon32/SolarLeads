export const DELIVERY_LABELS = {
  accepted: "Accepted by email provider",
  failed: "Email failed",
  skipped: "Email not sent",
  review: "Check provider first",
  sending: "Send in progress",
  unknown: "No delivery record",
} as const;
export type ReportDelivery = keyof typeof DELIVERY_LABELS;

export function readReportDelivery(status: unknown, sentAt: unknown): ReportDelivery {
  if (status === "homeowner_email_sent" || (typeof sentAt === "string" && Number.isFinite(Date.parse(sentAt)))) return "accepted";
  if (status === "homeowner_email_needs_review") return "review";
  if (status === "homeowner_email_sending") return "sending";
  // A missing column or malformed timestamp is not evidence that no email was sent.
  if (sentAt !== null) return "unknown";
  if (status === "homeowner_email_failed") return "failed";
  if (status === "homeowner_email_skipped") return "skipped";
  return "unknown";
}

export const retryableReportDelivery = (state: ReportDelivery) => state === "failed" || state === "skipped";

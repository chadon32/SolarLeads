import { BEST_TIME_OPTIONS, CONTACT_METHOD_OPTIONS } from "./lead-form-values";
import { isValidUsPhoneNumber, normalizePhoneNumber } from "./phone";

export const CONTACT_REQUEST_LABELS = {
  requested: "Installer contact requested",
  report: "Report only",
  unknown: "Preference unavailable",
} as const;
export type ContactRequest = keyof typeof CONTACT_REQUEST_LABELS;

export function readDashboardContact(consent: unknown, method: unknown, time?: unknown) {
  const request: ContactRequest = consent === true ? "requested" : consent === false ? "report" : "unknown";
  const preferredMethod = request === "requested" && typeof method === "string"
    ? CONTACT_METHOD_OPTIONS.find(option => option.toLowerCase() === method.trim().toLowerCase()) ?? null
    : null;
  const callbackTime = preferredMethod === "Phone" && typeof time === "string"
    ? BEST_TIME_OPTIONS.find(option => option.toLowerCase() === time.trim().toLowerCase()) ?? null : null;
  return { request, preferredMethod, callbackTime };
}

export function installerContactAction(lead: { contact: { request: ContactRequest; preferredMethod: string | null }; email: string; phone: string }) {
  if (lead.contact.request !== "requested") return null;
  if (lead.contact.preferredMethod === "Phone" && /^[+\d() .-]+$/.test(lead.phone) && isValidUsPhoneNumber(lead.phone)) {
    return { href: "tel:+1" + normalizePhoneNumber(lead.phone), label: "Call homeowner" };
  }
  if (lead.contact.preferredMethod === "Email") {
    const email = lead.email?.trim() ?? "";
    if (/^[a-z\d._+'-]+@[a-z\d.-]+\.[a-z]{2,}$/i.test(email)) {
      return { href: "mailto:" + email.split("@").map(encodeURIComponent).join("@"), label: "Draft email" };
    }
  }
  return null;
}

// Keep available consent fields even if a database is missing other optional columns.
// Remember only explicit missing-column errors, and only for this page request.
export const DASHBOARD_CONTACT_COLUMNS = ["installer_contact_consent", "preferred_contact_method", "best_time_to_contact", "owns_home", "solar_timeline", "quote_notes", "next_follow_up_at"];
export function withDashboardContactColumns<T extends { error: { code?: string; message: string } | null }>(
  query: (columns: string) => Promise<T>,
  optionalColumns: string[] = DASHBOARD_CONTACT_COLUMNS,
) {
  let optional = optionalColumns;
  return async (columns: string): Promise<T> => {
    for (;;) {
      const result = await query([columns, ...optional].join(", "));
      const error = result.error;
      if (!error || !["42703", "PGRST204"].includes(error.code ?? "")) return result;
      const missing = optional.find(name => new RegExp(`\\b${name}\\b`, "i").test(error.message));
      if (!missing) return result;
      optional = optional.filter(name => name !== missing);
    }
  };
}

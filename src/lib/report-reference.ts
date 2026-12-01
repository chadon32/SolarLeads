import { REPORT_SUPPORT_EMAIL } from "./brand";

const fullId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const shortId = /^[a-f0-9]{8}$/i;

// This is the human-readable ID printed on the PDF, not an access credential.
export function reportReference(value: unknown) {
  if (typeof value !== "string" || !(shortId.test(value) || fullId.test(value))) return null;
  return value.slice(0, 8).toUpperCase();
}

export function matchesReportReference(id: string, search: string) {
  const query = search.trim().replace(/^report(?:\s+id)?[\s:#-]+/i, "");
  return fullId.test(query) ? id.toLowerCase() === query.toLowerCase()
    : shortId.test(query) && reportReference(id) === query.toUpperCase();
}

export function reportHelpDraft(value?: string | null) {
  const ref = reportReference(value);
  const subject = "Solar report delivery help" + (ref ? " - " + ref : "");
  const body = "Please help me find my Solartelligence report." + (ref ? "\nReport ID: " + ref : "");
  return { body, href: `mailto:${REPORT_SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
}

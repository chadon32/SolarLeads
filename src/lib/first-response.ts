import type { ContactRequest } from "./dashboard-contact";
import type { LeadStatus } from "./lead-status";

type ResponseCandidate = {
  id: string;
  status: LeadStatus;
  createdAt: string;
  contact: { request: ContactRequest };
};

export function firstResponseRequests<T extends ResponseCandidate>(leads: readonly T[]): T[] {
  const submitted = (lead: T) => {
    const timestamp = Date.parse(lead.createdAt);
    return Number.isFinite(timestamp) ? timestamp : Infinity;
  };
  return leads
    // The submission API saves fresh opt-ins as "Quote Requested" (the "quoted" stage).
    .filter(lead => (lead.status === "new" || lead.status === "quoted") && lead.contact.request === "requested")
    .sort((a, b) => submitted(a) - submitted(b) || a.id.localeCompare(b.id));
}

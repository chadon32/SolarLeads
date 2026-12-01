import type { ContactRequest } from "./dashboard-contact";
import type { LeadStatus } from "./lead-status";

export const WORKLISTS = {
  requested: { label: "Installer requests", description: "Homeowners who asked to hear from an installer." },
  report: { label: "Report only", description: "These homeowners requested a report, not installer follow-up." },
  review: { label: "Needs review", description: "The contact preference or sales stage is missing or unrecognized. Do not assume permission to follow up." },
  test: { label: "Test records", description: "QA records stay available for inspection and never count toward the sales pipeline." },
} as const;
export type InstallerWorklist = keyof typeof WORKLISTS;
export type InstallerStage = LeadStatus | "unrecorded";
type RecordIdentity = { status: InstallerStage; contact: { request: ContactRequest } };

export function installerWorklist(lead: RecordIdentity): InstallerWorklist {
  if (lead.status === "test-lead") return "test";
  if (lead.contact.request === "report") return "report";
  if (lead.status === "unrecorded" || lead.contact.request !== "requested") return "review";
  return "requested";
}

export function installerSummary(leads: readonly (RecordIdentity & {
  leadScoreLabel: string; pdfGenerated: boolean; pdfDownloaded: boolean;
})[]) {
  const counts: Record<InstallerWorklist, number> = { requested: 0, report: 0, review: 0, test: 0 };
  let open = 0, won = 0, hot = 0, reports = 0, downloads = 0;
  for (const lead of leads) {
    const group = installerWorklist(lead);
    counts[group]++;
    if (group !== "requested") continue;
    if (["new", "contacted", "quoted"].includes(lead.status)) open++;
    if (lead.status === "closed-won") won++;
    if (["Hot Lead", "Premium Lead"].includes(lead.leadScoreLabel)) hot++;
    if (lead.pdfGenerated) reports++;
    if (lead.pdfDownloaded) downloads++;
  }
  return { counts, open, won, hot, reports, downloads };
}

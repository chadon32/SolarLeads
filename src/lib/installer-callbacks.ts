import { installerContactAction, type readDashboardContact } from "./dashboard-contact";
import { BEST_TIME_OPTIONS } from "./lead-form-values";
import { installerWorklist, type InstallerStage } from "./installer-worklists";

export const CALLBACK_WINDOWS = [...BEST_TIME_OPTIONS, "Not recorded"] as const;
export type CallbackWindow = (typeof CALLBACK_WINDOWS)[number];

type Candidate = {
  id: string; createdAt: string; status: InstallerStage; followUpStatus: string;
  contact: ReturnType<typeof readDashboardContact>; email: string; phone: string;
};

export function callbackWindow(time: string | null): CallbackWindow {
  return BEST_TIME_OPTIONS.find(value => value === time) ?? "Not recorded";
}

export function installerCallbackPlan<T extends Candidate>(leads: readonly T[]) {
  const byWindow: Record<CallbackWindow, T[]> = {
    Morning: [], Afternoon: [], Evening: [], Weekend: [], "Not recorded": [],
  };
  const timestamp = (lead: T) => {
    const time = Date.parse(lead.createdAt);
    return Number.isFinite(time) ? time : Infinity;
  };
  const all = leads.filter(lead =>
    installerWorklist(lead) === "requested" &&
    (lead.status === "new" || lead.status === "contacted" || lead.status === "quoted") &&
    !["Closed", "Lost"].includes(lead.followUpStatus) &&
    lead.contact.preferredMethod === "Phone" && installerContactAction(lead) !== null
  ).sort((a, b) => timestamp(a) - timestamp(b) || a.id.localeCompare(b.id));
  for (const lead of all) byWindow[callbackWindow(lead.contact.callbackTime)].push(lead);
  return { all, byWindow };
}

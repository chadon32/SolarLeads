import type { LeadStatus } from "./lead-status";
import type { ContactRequest } from "./dashboard-contact";
import { visitTimes } from "./site-visit-calendar";

export type ReminderCandidate = {
  id: string;
  status: LeadStatus | "unrecorded";
  contact: { request: ContactRequest };
  nextFollowUpAt?: string | null;
};

export function eligibleForReminder(lead: ReminderCandidate) {
  return lead.contact.request === "requested" && ["new", "contacted", "quoted"].includes(lead.status);
}

export function fromPhoenixInput(input: string) {
  const [date, time] = input.split("T");
  return input.length === 16 ? visitTimes({ date, time, minutes: 30 })?.start.toISOString() ?? null : null;
}

export function toPhoenixInput(instant?: string | null) {
  const timestamp = Date.parse(instant ?? "");
  return Number.isFinite(timestamp) ? new Date(timestamp - 7 * 3600000).toISOString().slice(0, 16) : "";
}

export function reminderPreset(kind: "hour" | "weekday", now: Date) {
  if (!Number.isFinite(now.getTime())) return "";
  if (kind === "hour") return toPhoenixInput(new Date(now.getTime() + 3_600_000).toISOString());
  const date = toPhoenixInput(now.toISOString()).slice(0, 10);
  const next = new Date(date + "T09:00:00Z");
  do { next.setUTCDate(next.getUTCDate() + 1); } while ([0, 6].includes(next.getUTCDay()));
  return next.toISOString().slice(0, 16);
}

const dateLabel = new Intl.DateTimeFormat("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" });
export function reminderLabel(instant: string) {
  return Number.isFinite(Date.parse(instant)) ? dateLabel.format(new Date(instant)) : "Date unavailable";
}

export function savedReminderLabel(at?: string | null) {
  if (at === null) return "Not set";
  return at && Number.isFinite(Date.parse(at)) ? reminderLabel(at) + " (Phoenix)" : "Date unavailable";
}

export function reminderAgenda<T extends ReminderCandidate>(leads: readonly T[], asOf: string) {
  const now = Date.parse(asOf);
  const today = toPhoenixInput(asOf).slice(0, 10);
  return leads.flatMap(lead => {
    if (!eligibleForReminder(lead) || !lead.nextFollowUpAt) return [];
    const at = lead.nextFollowUpAt;
    const timestamp = Date.parse(at);
    if (!Number.isFinite(timestamp) || !Number.isFinite(now)) return [];
    const group = timestamp <= now ? "Due now" : toPhoenixInput(at).startsWith(today) ? "Later today" : "Upcoming";
    return [{ lead, at, timestamp, group }];
  }).sort((a, b) => a.timestamp - b.timestamp || a.lead.id.localeCompare(b.lead.id));
}

/** A missing storage column is not evidence that a homeowner has no reminder. */
export function installerReminderQueues<T extends ReminderCandidate & { createdAt: string }>(leads: readonly T[], asOf: string) {
  const eligible = leads.filter(eligibleForReminder);
  const due = reminderAgenda(eligible, asOf).filter(item => item.group !== "Upcoming");
  const submitted = (lead: T) => {
    const time = Date.parse(lead.createdAt);
    return Number.isFinite(time) ? time : Infinity;
  };
  const unscheduled = eligible.filter(lead => lead.nextFollowUpAt === null)
    .sort((a, b) => submitted(a) - submitted(b) || a.id.localeCompare(b.id));
  const unavailable = eligible.filter(lead => lead.nextFollowUpAt !== null && !Number.isFinite(Date.parse(lead.nextFollowUpAt ?? ""))).length;
  return { due, unscheduled, unavailable };
}

import type { LeadStatus } from "./lead-status";
import type { ContactRequest } from "./dashboard-contact";
import { visitTimes } from "./site-visit-calendar";

export type ReminderCandidate = {
  id: string;
  status: LeadStatus;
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
export const reminderLabel = (instant: string) => dateLabel.format(new Date(instant));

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

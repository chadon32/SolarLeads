import { eligibleForReminder, type ReminderCandidate } from "./lead-reminder";
import { reportReference } from "./report-reference";
import { calendarStamp } from "./site-visit-calendar";

type CalendarItem = { id: string; at: string };
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const zonedInstant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/i;
const week = 7 * 86_400_000;

export function reminderCalendarItems(leads: readonly ReminderCandidate[], weekStartingAt?: string): CalendarItem[] {
  const start = weekStartingAt === undefined ? null : Date.parse(weekStartingAt);
  if (start !== null && !Number.isFinite(start)) return [];
  const items = new Map<string, CalendarItem>();
  for (const lead of leads) {
    const at = lead.nextFollowUpAt;
    if (!eligibleForReminder(lead) || !uuid.test(lead.id) || !at || !zonedInstant.test(at)) continue;
    const time = Date.parse(at);
    if (!Number.isFinite(time) || (start !== null && (time < start || time >= start + week))) continue;
    const id = lead.id.toLowerCase();
    items.set(id, { id, at: new Date(time).toISOString() });
  }
  return [...items.values()].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

export async function reminderCalendar(items: readonly CalendarItem[], created: Date) {
  if (!items.length || !Number.isFinite(created.getTime())) return null;
  const events = await Promise.all(items.map(async ({ id, at }) => {
    const time = new Date(at);
    if (!uuid.test(id) || !zonedInstant.test(at) || !Number.isFinite(time.getTime())) return null;
    // A stable event ID even when the reminder moves; never put the private lead UUID in the file.
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("solar:follow-up:" + id.toLowerCase()));
    const uid = Array.from(new Uint8Array(hash, 0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
    return [
      "BEGIN:VEVENT", "UID:followup-" + uid + "@solartelligence.com", "DTSTAMP:" + calendarStamp(created),
      "DTSTART:" + calendarStamp(time), "SUMMARY:Solar follow-up - report " + reportReference(id),
      "DESCRIPTION:Look up the report ID in the team dashboard before outreach.",
      "CLASS:PRIVATE", "TRANSP:TRANSPARENT", "END:VEVENT",
    ].join("\r\n");
  }));
  if (events.includes(null)) return null;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SolarTelligence//Team reminders//EN", ...events, "END:VCALENDAR", ""].join("\r\n");
}

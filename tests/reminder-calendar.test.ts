import assert from "node:assert/strict";
import test from "node:test";
import { reminderCalendar, reminderCalendarItems } from "../src/lib/reminder-calendar";
import type { ReminderCandidate } from "../src/lib/lead-reminder";

const id = "1234abcd-0000-4000-8000-000000000001";
const base: ReminderCandidate = { id, status: "new", contact: { request: "requested" }, nextFollowUpAt: "2028-03-01T00:00:00-07:00" };
const now = new Date("2028-03-01T07:00:00.000Z");

test("weekly calendar uses saved eligible reminders and a half-open seven-day window", () => {
  const item = (at: string, n: number) => ({ ...base, id: id.slice(0,-1) + n, nextFollowUpAt: at });
  const leads: ReminderCandidate[] = [
    item("2028-03-08T06:59:59Z", 2), item("2028-03-01T06:59:59Z", 3), item("2028-03-08T07:00:00Z", 4), base, base,
    ...(["closed-won", "closed-lost", "test-lead", "unrecorded"] as const).map(status => ({ ...base, status })),
    ...(["report", "unknown"] as const).map(request => ({ ...base, contact: { request } })),
    ...([null, undefined, "not a date", "2028-03-01T07:00:00"].map(nextFollowUpAt => ({ ...base, nextFollowUpAt }))),
  ];
  // Each ineligible record must be excluded in its own right, not just deduplicated.
  for (const lead of leads.slice(5)) assert.deepEqual(reminderCalendarItems([lead]), []);
  assert.deepEqual(reminderCalendarItems(leads, now.toISOString()).map(item => item.at), [now.toISOString(), "2028-03-08T06:59:59.000Z"]);
  assert.equal(reminderCalendarItems([leads[2]]).length, 1);
  assert.deepEqual(reminderCalendarItems([base], "invalid"), []);
});

test("calendar links the same task after rescheduling without exposing the lead UUID or contact data", async () => {
  const lead = { ...base, name: "Private Customer", email: "private@example.test", phone: "555-0100", address: "Secret Street", notes: "Do not copy" };
  const samePrefix = { ...lead, id: id.slice(0, -1) + "2" };
  const file = (await reminderCalendar(reminderCalendarItems([lead, samePrefix]), now))!;
  const lines = file.split("\r\n");
  const uids = lines.filter(line => line.startsWith("UID:"));
  assert.equal(new Set(uids).size, 2);
  assert.equal(lines.filter(line => line === "BEGIN:VEVENT").length, 2);
  assert.ok(lines.includes("DTSTART:20280301T070000Z"));
  assert.ok(lines.includes("SUMMARY:Solar follow-up - report 1234ABCD"));
  assert.ok(lines.includes("CLASS:PRIVATE") && lines.includes("TRANSP:TRANSPARENT"));
  for (const value of [id, samePrefix.id, lead.name, lead.email, lead.address, lead.notes, lead.phone]) assert.ok(!file.includes(value));
  assert.doesNotMatch(file, /^(?:ATTENDEE|ORGANIZER|LOCATION|URL|METHOD|BEGIN:VALARM)[:;]/m);
  assert.ok(lines.every(line => Buffer.byteLength(line) <= 75));
  assert.ok(file.endsWith("END:VCALENDAR\r\n"));
  const changed = await reminderCalendar(reminderCalendarItems([{ ...lead, nextFollowUpAt: "2028-03-02T12:34:00Z" }]), now);
  assert.ok(changed?.includes(uids[0]) && changed.includes("DTSTART:20280302T123400Z"));
  assert.equal(await reminderCalendar([], now), null);
  assert.equal(await reminderCalendar([{ id: "1234ABCD\r\nATTENDEE:x", at: now.toISOString() }], now), null);
});

import assert from "node:assert/strict";
import test from "node:test";
import { fromPhoenixInput, reminderAgenda, reminderPreset, toPhoenixInput } from "../src/lib/lead-reminder";
import type { LeadStatus } from "../src/lib/lead-status";
import type { ContactRequest } from "../src/lib/dashboard-contact";

test("Phoenix inputs round-trip regardless of device time zone and invalid dates are rejected", () => {
  for (const local of ["2027-01-01T00:15", "2028-02-29T09:30", "2027-07-01T22:45"]) {
    assert.equal(toPhoenixInput(fromPhoenixInput(local)), local);
  }
  assert.equal(fromPhoenixInput("2027-07-01T22:45"), "2027-07-02T05:45:00.000Z");
  for (const bad of ["", "2027-02-29T10:30", "2027-11-01T24:00"]) assert.equal(fromPhoenixInput(bad), null);
});

test("reminder suggestions use Phoenix civil days, including weekends, year-end and midnight", () => {
  assert.equal(reminderPreset("hour", new Date("2027-01-01T06:15:00Z")), "2027-01-01T00:15");
  assert.equal(reminderPreset("weekday", new Date("2027-01-01T06:15:00Z")), "2027-01-01T09:00");
  for (const utc of ["2027-01-01T22:00:00Z", "2027-01-02T23:00:00Z", "2027-01-03T23:00:00Z"]) {
    assert.equal(reminderPreset("weekday", new Date(utc)), "2027-01-04T09:00");
  }
  assert.equal(reminderPreset("hour", new Date(NaN)), "");
});

test("the agenda sorts saved dates, groups by Phoenix midnight and excludes non-actionable records", () => {
  const lead = (id: string, nextFollowUpAt: string | null, status: LeadStatus = "contacted", request: ContactRequest = "requested") =>
    ({ id, nextFollowUpAt, status, contact: { request } });
  const now = "2027-03-02T06:00:00Z"; // 11 pm on March 1 in Phoenix
  const list = [lead("tomorrow", "2027-03-02T07:00:00Z"), lead("today", "2027-03-02T06:30:00Z"),
    lead("due", now, "quoted"), lead("late", "2027-02-28T15:00:00Z", "new"), lead("none", null), lead("broken", "invalid"),
    lead("report", now, "new", "report"), lead("unknown", now, "quoted", "unknown"),
    ...(["closed-won", "closed-lost", "test-lead"] as const).map(stage => lead(stage, now, stage))];
  assert.deepEqual(reminderAgenda(list, now).map(x => [x.lead.id, x.group]), [
    ["late", "Due now"], ["due", "Due now"], ["today", "Later today"], ["tomorrow", "Upcoming"],
  ]);
});

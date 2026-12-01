import assert from "node:assert/strict";
import test from "node:test";
import { CALLBACK_WINDOWS, installerCallbackPlan } from "../src/lib/installer-callbacks";
import { readDashboardContact } from "../src/lib/dashboard-contact";
import type { InstallerStage } from "../src/lib/installer-worklists";

const base = {
  id: "a", status: "quoted" as InstallerStage, createdAt: "2026-04-20T12:00:00Z",
  followUpStatus: "Report sent", email: "demo@example.test", phone: "(202) 555-0147",
  contact: readDashboardContact(true, "Phone", "Weekend"),
};

test("the callback planner requires an open request, explicit phone preference and usable number", () => {
  const rejected = [
    ...(["test-lead", "closed-won", "closed-lost", "unrecorded"] as const).map(status => ({ ...base, status })),
    ...["Lost", "Closed"].map(followUpStatus => ({ ...base, followUpStatus })),
    ...[false, null, "true"].map(consent => ({ ...base, contact: readDashboardContact(consent, "Phone", "Weekend") })),
    ...["Email", null, "Text"].map(method => ({ ...base, contact: readDashboardContact(true, method, "Weekend") })),
    ...["", "no number", "000-000-0000"].map(phone => ({ ...base, phone })),
  ];
  assert.deepEqual(installerCallbackPlan([base, ...rejected]).all, [base]);
});

test("callback windows reflect actual preferences, sort stably and keep missing windows separate", () => {
  const make = (id: string, window: string | null, createdAt: string, status: InstallerStage = "new") => ({
    ...base, id, status, createdAt, contact: readDashboardContact(true, "Phone", window),
  });
  const leads = [make("z", "Weekend", "bad date"), make("c", "Morning", "2026-02-02"),
    make("b", " morning ", "2026-02-02", "contacted"), make("a", "Lunch", "2026-01-01"), make("d", null, "2026-02-28")];
  const plan = installerCallbackPlan(leads);
  assert.deepEqual(plan.all.map(lead => lead.id), ["a", "b", "c", "d", "z"]);
  assert.deepEqual(plan.byWindow.Morning.map(lead => lead.id), ["b", "c"]);
  assert.deepEqual(plan.byWindow["Not recorded"].map(lead => lead.id), ["a", "d"]);
  assert.equal(plan.byWindow.Evening.length, 0);
  assert.equal(CALLBACK_WINDOWS.reduce((n, key) => n + plan.byWindow[key].length, 0), plan.all.length);
  assert.equal(leads[0].id, "z");
});

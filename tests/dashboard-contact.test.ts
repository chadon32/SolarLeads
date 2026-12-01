import { strict as assert } from "node:assert";
import test from "node:test";
import { installerContactAction, readDashboardContact, withDashboardContactColumns } from "../src/lib/dashboard-contact";

test("explicit installer preference is independent of pipeline stage or contact details", () => {
  assert.deepEqual(readDashboardContact(true, " email ", "Weekend"), { request: "requested", preferredMethod: "Email", callbackTime: null });
  assert.deepEqual(readDashboardContact(true, "phone", " evening "), { request: "requested", preferredMethod: "Phone", callbackTime: "Evening" });
  assert.deepEqual(readDashboardContact(true, "unspecified", "Weekend"), { request: "requested", preferredMethod: null, callbackTime: null });
  assert.deepEqual(readDashboardContact(false, "Phone", "Weekend"), { request: "report", preferredMethod: null, callbackTime: null });
  for (const value of [null, undefined, "true", 1]) {
    assert.deepEqual(readDashboardContact(value, "Email"), { request: "unknown", preferredMethod: null, callbackTime: null });
  }
});

test("only the explicitly requested channel offers a manual action with a usable destination", () => {
  const details = { phone: "(202) 555-0147", email: "qa+one@example.test" };
  for (const consent of [false, null, undefined]) {
    assert.equal(installerContactAction({ ...details, contact: readDashboardContact(consent, "Email") }), null);
  }
  assert.equal(installerContactAction({ ...details, contact: readDashboardContact(true, "Phone") })?.href, "tel:+12025550147");
  assert.equal(installerContactAction({ ...details, contact: readDashboardContact(true, "Email") })?.href, "mailto:qa%2Bone@example.test");
  assert.equal(installerContactAction({ ...details, phone: "", contact: readDashboardContact(true, "Phone") }), null);
  assert.equal(installerContactAction({ ...details, email: "", contact: readDashboardContact(true, "Email") }), null);
});

test("legacy projections drop only explicitly missing fields and retain known consent", async () => {
  const calls: string[] = [];
  const read = withDashboardContactColumns(async columns => {
    calls.push(columns);
    return { error: columns.includes("preferred_contact_method")
      ? { code: "42703", message: "column leads.preferred_contact_method does not exist" } : null };
  });
  assert.equal((await read("id")).error, null);
  assert.equal((await read("id,status")).error, null);
  assert.deepEqual(calls, ["id, installer_contact_consent, preferred_contact_method, best_time_to_contact", "id, installer_contact_consent, best_time_to_contact", "id,status, installer_contact_consent, best_time_to_contact"].map(columns => columns + ", owns_home, solar_timeline, quote_notes, next_follow_up_at"));
});

test("missing optional columns falls back once per column; other errors propagate", async () => {
  let calls = 0;
  const read = withDashboardContactColumns(async columns => {
    calls++;
    const field = ["installer_contact_consent", "preferred_contact_method", "best_time_to_contact", "quote_notes", "solar_timeline", "owns_home", "next_follow_up_at"].find(key => columns.includes(key));
    return { error: field ? { code: "PGRST204", message: `Could not find the '${field}' column` } : null };
  });
  assert.equal((await read("id")).error, null);
  assert.equal(calls, 8);
  for (const error of [
    { code: "42501", message: "permission denied for installer_contact_consent" },
    { code: "42703", message: "column leads.other_field does not exist" },
  ]) {
    let tries = 0;
    const fail = withDashboardContactColumns(async () => { tries++; return { error }; });
    assert.deepEqual((await fail("id")).error, error);
    assert.equal(tries, 1);
  }
});

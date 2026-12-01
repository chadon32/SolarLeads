import assert from "node:assert/strict";
import test from "node:test";
import { checkPanelSchedule, MAX_PANEL_GROUPS } from "../src/lib/panel-schedule";

const mixed = [{ count: "12", watts: "400" }, { count: "8", watts: "445" }]; // 8,360 W
test("mixed groups add in watts; only a wholly empty row can be ignored", () => {
  const result = checkPanelSchedule([...mixed, { count: " ", watts: "" }], "8.360");
  assert.deepEqual(result.total, { panels: 20, watts: 8360 });
  assert.equal(result.summary, "20 panels / 8.36 kW DC");
  assert.match(result.comparison!, /matches.*exactly/);
  assert.match(result.text!, /8 x 445 W = 3.56 kW DC/);
  assert.match(result.text!, /Quoted system size: 8.360 kW DC/);
  assert.equal(checkPanelSchedule(mixed, "").comparison, null);
  assert.ok(checkPanelSchedule(mixed, "").text);
  assert.equal(checkPanelSchedule([], "").total, null);
  const partial = checkPanelSchedule([...mixed, { count: "3", watts: "" }], "");
  assert.equal(partial.rows[2].invalidWatts, true);
  assert.equal(partial.text, null);
  assert.equal(partial.total, null);
});

test("DC size checks honor the printed precision, including trailing zeros and half a rounding step", () => {
  assert.match(checkPanelSchedule(mixed, "8.4").comparison!, /matches when rounded/);
  assert.match(checkPanelSchedule(mixed, "8.40").comparison!, /0.04 kW DC below/);
  assert.match(checkPanelSchedule(mixed, "8.1").comparison!, /0.26 kW DC above/);
  assert.match(checkPanelSchedule([{ count: "20", watts: "425" }], "9").comparison!, /matches when rounded/);
  assert.match(checkPanelSchedule([{ count: "20", watts: "425" }], "8").comparison!, /0.5 kW DC above/);
});

test("never export invalid, ambiguous, or oversized schedules", () => {
  assert.deepEqual(checkPanelSchedule([{ count: "1", watts: "1,200" }], "").total, { panels: 1, watts: 1200 });
  for (const invalid of ["-1", "0", "1e3", "400 W", "1.5", "10000", "12,00"]) {
    assert.equal(checkPanelSchedule([{ count: "1", watts: invalid }], "").text, null);
    assert.equal(checkPanelSchedule([{ count: invalid, watts: "400" }], "").text, null);
  }
  for (const quoted of ["bogus", "0.000", "-42", "1e6", "8,4", "8.4000", "1000000"]) {
    const result = checkPanelSchedule(mixed, quoted);
    assert.equal(result.invalidQuote, true);
    assert.equal(result.text, null);
    assert.equal(result.comparison, null);
    assert.equal(result.total?.watts, 8360);
  }
  const group = { count: "9999", watts: "9999" };
  assert.ok(Number.isSafeInteger(checkPanelSchedule(Array(MAX_PANEL_GROUPS).fill(group), "").total?.watts));
  assert.equal(checkPanelSchedule(Array(MAX_PANEL_GROUPS + 1).fill(group), "").total, null);
});

import assert from "node:assert/strict";
import test from "node:test";
import { compareSetups, type EstimateSnapshot } from "../src/lib/setup-comparison";

const base: EstimateSnapshot = { panelId: "p1", inverterType: "string", batteryId: null, monthlyBill: 211,
  panelCount: 18, module: "Test module", inverter: "String", battery: "No battery", systemKw: 7.2,
  installedCost: 20000, annualSavings: 1090.49 };

test("comparison is reversible and differences agree with displayed whole dollars", () => {
  const changed = { ...base, panelCount: 20, annualSavings: 1220.51, installedCost: 23000 };
  const a = compareSetups(base, changed), b = compareSetups(changed, base);
  assert.equal(a.canSwap, true);
  assert.match(a.summary, /\$131 higher/);
  assert.match(b.summary, /\$131 lower/);
  assert.deepEqual(a.rows.map(r => [r.label, r.current, r.baseline]), b.rows.map(r => [r.label, r.baseline, r.current]));
  for (const r of a.rows) assert.ok(a.text.includes(r.label + "\n  Pinned baseline: " + r.baseline + "\n  Current setup: " + r.current));
  assert.equal(compareSetups(base, { ...base }).canSwap, false);
  for (const change of [{ batteryId: "b1" }, { inverterType: "optimizers" as const }, { panelId: "p2" }, { monthlyBill: 210 }]) {
    assert.equal(compareSetups(base, { ...base, ...change }).canSwap, true);
  }
});

test("download includes no private route, location, form data or machine identifiers", () => {
  const extra = { ...base, panelId: "private-machine-id", reportUrl: "/report/private", address: "123 Secret St", email: "person@example.test", phone: "555-private" };
  const result = compareSetups(extra, extra);
  assert.match(result.summary, /matches your baseline/);
  assert.match(result.text, /not installer quotes/);
  assert.doesNotMatch(result.text, /private|Secret St|example\.test/);
});

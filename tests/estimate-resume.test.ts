import assert from "node:assert/strict";
import test from "node:test";
import { forgetMatchingEstimate, readEstimate, RESUME_KEY, RESUME_TTL, saveEstimate } from "../src/lib/estimate-resume";

function memory() {
  const entries = new Map<string, string>();
  return { getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); } };
}

test("resume keeps only setup inputs, supports older saves and never extends expiry on read", () => {
  const store = memory(), now = Date.now();
  const legacy = { address: "123 Test Ln", monthlyBill: 231, panelCount: 17, latitude: 33, longitude: -111,
    addBattery: true, inverterType: "optimizers" as const, selectedPanelId: "rec-alpha-pure-rx", batteryOption: "powerwall3",
    systemKw: 7, reportUrl: "private-token", email: "qa@example.test", savedAt: new Date(now).toISOString() };
  store.setItem(RESUME_KEY, JSON.stringify(legacy));
  const restored = readEstimate(store, now + RESUME_TTL - 1);
  assert.equal(restored?.monthlyBill, 231);
  assert.equal(restored?.savedAt, legacy.savedAt);
  assert.equal(restored?.selectedPanelId, legacy.selectedPanelId);
  assert.ok(!JSON.stringify(restored).includes("private-token"));
  saveEstimate(store, legacy, now);
  assert.doesNotMatch(store.getItem(RESUME_KEY)!, /private-token|email|systemKw/);
  assert.equal(readEstimate(store, now + RESUME_TTL), null);
  assert.equal(store.getItem(RESUME_KEY), null);
});

test("malformed, expired and future saves do not reappear; unsupported settings are ignored", () => {
  const store = memory(), now = Date.now();
  for (const raw of ["", "{", "null", "[]", ...["invalid", new Date(now + 1).toISOString(), new Date(now - RESUME_TTL).toISOString()].map(savedAt => JSON.stringify({ savedAt, address: "123 Test Ln" }))]) {
    store.setItem(RESUME_KEY, raw);
    assert.equal(readEstimate(store, now), null);
    assert.equal(store.getItem(RESUME_KEY), null);
  }
  store.setItem(RESUME_KEY, JSON.stringify({ address: "123 Test Ln", savedAt: new Date(now).toISOString(),
    latitude: 33, longitude: 200, panelCount: -2, monthlyBill: "200", inverterType: "bad", selectedPanelId: {} }));
  const restored = readEstimate(store, now);
  assert.ok(restored);
  for (const key of ["latitude", "longitude", "panelCount", "monthlyBill", "inverterType", "selectedPanelId"] as const) assert.equal(restored[key], undefined);
});

test("report success only clears a matching property", () => {
  const store = memory();
  saveEstimate(store, { address: "123 Test Lane, Mesa, AZ" });
  forgetMatchingEstimate(store, "125 Test Lane, Mesa, AZ");
  assert.ok(readEstimate(store));
  forgetMatchingEstimate(store, "123 TEST LANE, Mesa AZ");
  assert.equal(readEstimate(store), null);
});

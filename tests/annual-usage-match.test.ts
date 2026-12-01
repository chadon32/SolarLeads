import assert from "node:assert/strict";
import test from "node:test";
import { annualEnergyMatch, annualMatchLabel, findAnnualLayout, readAnnualUsage } from "../src/lib/annual-usage-match";

test("annual utility use accepts whole kWh with optional grouping, not bills or invalid values", () => {
  assert.deepEqual(readAnnualUsage("  "), { kind: "empty" });
  for (const [raw, kwh] of [["1", 1], [" 12,345 ", 12345], ["12000", 12000], ["1,000,000", 1000000]] as const) {
    assert.deepEqual(readAnnualUsage(raw), { kind: "valid", kwh });
  }
  for (const raw of ["0", "1,000,001", "$12,000", "12,00", "1e4", "12.5", "-1", "10000 kWh", "9".repeat(200)]) {
    assert.deepEqual(readAnnualUsage(raw), { kind: "invalid" });
  }
});

test("first-year supply applies the US AC output factor once and retains surplus above 100 percent", () => {
  assert.deepEqual(annualEnergyMatch(12000, 12000), { acKwh: 10200, gapKwh: -1800, percent: 85 });
  assert.deepEqual(annualEnergyMatch(20000, 17000), { acKwh: 17000, gapKwh: 0, percent: 100 });
  assert.deepEqual(annualEnergyMatch(20000, 10000), { acKwh: 17000, gapKwh: 7000, percent: 170 });
  assert.equal(annualEnergyMatch(13600, 12000)?.acKwh, 11560);
});

test("finder checks actual layouts in order, including a matching smaller layout when the maximum falls short", () => {
  const visits: number[] = [];
  assert.deepEqual(findAnnualLayout(1000, 4, count => {
    visits.push(count);
    return [500, 1176, 1180, 1170][count - 1];
  }), { kind: "match", count: 3, acKwh: 1003, missing: 0 });
  assert.deepEqual(visits, [1, 2, 3]);
  const rounded = annualEnergyMatch(1176, 1000)!;
  assert.equal(rounded.acKwh, 1000);
  assert.equal(annualMatchLabel(rounded.percent), "Just under 100%");
  assert.deepEqual(findAnnualLayout(850, 1, () => 1000), { kind: "match", count: 1, acKwh: 850, missing: 0 });
});

test("unknown production is not a proven shortfall or evidence of a smallest match", () => {
  assert.deepEqual(findAnnualLayout(1000, 2, count => count === 1 ? NaN : 2000), { kind: "match", count: 2, acKwh: 1700, missing: 1 });
  assert.deepEqual(findAnnualLayout(1000, 2, () => 1176), { kind: "shortfall" });
  assert.deepEqual(findAnnualLayout(1000, 2, () => 0), { kind: "incomplete" });
  for (const [target, max] of [[0, 3], [1_000_001, 10], [2, 0], [10, 2.5], [NaN, Infinity]]) {
    assert.deepEqual(findAnnualLayout(target, max, () => assert.fail("unexpected lookup")), { kind: "incomplete" });
  }
});

test("no result for missing production or unusable usage; rounding cannot falsely imply an annual match", () => {
  for (const value of [NaN, -1, Infinity, 0, Number.MAX_VALUE]) assert.equal(annualEnergyMatch(value, 12000), null);
  for (const value of [NaN, -1, Infinity, 0, 0.5, 1000001]) assert.equal(annualEnergyMatch(12000, value), null);
  assert.equal(annualMatchLabel(0.02), "Under 1%");
  assert.equal(annualMatchLabel(99.99), "Just under 100%");
  assert.equal(annualMatchLabel(100.01), "Just over 100%");
  assert.equal(annualMatchLabel(100), "100%");
  assert.equal(annualMatchLabel(129.9), "130%");
});

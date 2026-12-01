import test from "node:test";
import assert from "node:assert/strict";
import { blankProposal, reviewProposal } from "../src/lib/report-proposal-review";

const roof = { panelCount: 20, systemSizeKw: 8.245, annualKwh: 15000.2 };

test("the pre-visit worksheet has only measurements and discussion prompts", () => {
  const record = { ...roof, name: "Private Owner", address: "Private Street", reportLink: "https://example.test/private" };
  const result = reviewProposal(record, blankProposal);
  assert.equal(result.validCount, 0);
  assert.equal(result.comparisonCount, 0);
  assert.match(result.worksheet!, /8\.245 kW DC/);
  assert.match(result.worksheet!, /Installer proposal: Not supplied/);
  assert.doesNotMatch(result.worksheet!, /Private|https:|example\.test/);
});

test("comparison uses consistent rounded units, including zero and partial legacy reports", () => {
  const r = reviewProposal(roof, { panelCount: "19", systemSizeKw: "8.255", annualKwh: "15,000" });
  assert.deepEqual(r.rows.map(x => x.difference), ["1 panel below the report.", "0.01 kW DC above the report.", "Matches at the precision shown."]);
  assert.equal(r.comparisonCount, 3);
  const legacy = reviewProposal({ panelCount: null, systemSizeKw: null, annualKwh: 0 }, { ...blankProposal, panelCount: "19", annualKwh: "0" });
  assert.equal(legacy.rows[0].saved, "Not recorded");
  assert.equal(legacy.rows[0].difference, null);
  assert.equal(legacy.rows[2].saved, "0 kWh/year");
  assert.equal(legacy.validCount, 2);
  assert.equal(legacy.comparisonCount, 1);
});

test("invalid entries are never partially parsed or put in a downloadable worksheet", () => {
  for (const [key, value] of [
    ["panelCount", "1.5"], ["panelCount", "0"], ["panelCount", "2,30"], ["systemSizeKw", "8 kW"],
    ["systemSizeKw", "0"], ["systemSizeKw", "7.5555"], ["annualKwh", "-2"], ["annualKwh", "2e4"],
    ["annualKwh", "999999999999999999"], ["annualKwh", "12,00"], ["annualKwh", "<script>"],
  ]) {
    const r = reviewProposal(roof, { ...blankProposal, [key]: value });
    assert.equal(r.invalid, true, key + ": " + value);
    assert.equal(r.worksheet, null);
  }
});

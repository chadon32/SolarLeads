import assert from "node:assert/strict";
import test from "node:test";
import { calculateBillAverage } from "../src/lib/bill-average";
import { BILL_CSV_TEMPLATE, HISTORY_SIZE_LIMIT, mergeBillHistory, parseBillHistory } from "../src/lib/bill-history-import";

test("a downloaded template round-trips; blanks preserve entries and a recorded zero replaces one", () => {
  const filled = BILL_CSV_TEMPLATE.replace("January,", 'January,"$1,200.25"').replace("December,", "December,0");
  const parsed = parseBillHistory("\uFEFF" + filled);
  assert.equal(parsed.error, null);
  assert.deepEqual(parsed.entries, [{ month: 0, amount: "1200.25" }, { month: 11, amount: "0.00" }]);
  const current = Array<string>(12).fill("");
  current[1] = "150.50";
  current[11] = "200";
  const merged = mergeBillHistory(current, parsed.entries);
  assert.equal(merged[1], "150.50");
  assert.equal(current[11], "200");
  assert.equal(calculateBillAverage({ months: merged }).monthlyBill, 450);
});

test("out-of-order spreadsheet rows can cross a year boundary inside one 12-month window", () => {
  const parsed = parseBillHistory("Month\tAmount ($)\r\n2026-01\t$1,001.60\n2025-02\t.50\n\n2025-12\t");
  assert.deepEqual(parsed, { error: null, entries: [{ month: 0, amount: "1001.60" }, { month: 1, amount: "0.50" }] });
});

test("imports explain the first bad row, never guessing extra columns, duplicates, missing years, or units", () => {
  for (const [raw, error] of [
    ["Jan,199\nJanuary,200", /Row 2.*twice/], ["Jan,199\n2026-02,200", /Row 2.*throughout/],
    ["2025-01,199\n2026-02,200", /Row 2.*12-month/], ["Month,kWh\nJan,20", /Row 1.*dollar/],
    ["Jan,1,245.50", /Row 1.*two columns/], ["01/15/2026,12", /Row 1.*month name/],
    ["Jan,$3.499", /Row 1.*two decimal/], ["Jan,=123", /Row 1.*nonnegative/],
    ['Jan,"2.50', /Row 1.*two columns/], ["Jan,25\nFeb,-5", /Row 2.*nonnegative/],
    ["x".repeat(HISTORY_SIZE_LIMIT + 1), /16 KB/], [BILL_CSV_TEMPLATE, /at least one month/],
  ] as const) {
    const result = parseBillHistory(raw);
    assert.match(result.error ?? "", error);
    assert.deepEqual(result.entries, []);
  }
});

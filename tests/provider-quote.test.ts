import assert from "node:assert/strict";
import test from "node:test";
import {
  EMPTY_PROVIDER_QUOTES,
  evaluateProviderQuote,
  type PriceUnit,
  type ProviderDraft,
} from "../src/lib/provider-quote";

const fixed: ProviderDraft = { price: "100", years: "3", increase: "10", upfront: "100" };

function calculate(patch: Partial<ProviderDraft> = {}, unit: PriceUnit = "monthly", kwh = 10000) {
  return evaluateProviderQuote({
    ...EMPTY_PROVIDER_QUOTES, unit, [unit]: { ...fixed, ...patch },
  }, kwh, 1300);
}

test("monthly schedule starts increases in year two and counts upfront costs exactly once", () => {
  const result = calculate();
  assert.equal(result.monthly, 100);
  assert.equal(result.contract?.firstHigherYear, 2);
  assert.equal(result.contract?.totalPaid, 1200 + 1320 + 1452 + 100);
  assert.equal(result.contract?.netSavings, -172);
  assert.equal(result.contract?.years, 3);
  assert.ok(Math.abs((result.contract?.lastMonthly ?? 0) - 121) < 0.0001);
  const one = calculate({ years: "1" });
  assert.equal(one.contract?.firstHigherYear, null);
  assert.equal(one.contract?.totalPaid, 1300);
  assert.equal(one.contract?.netSavings, 0);
});

test("a cents quote equals a dollars quote, all generated kWh are priced and rounding is deferred", () => {
  const cents = calculate({ price: "12.5" }, "cents");
  const dollars = calculate({ price: "0.125" }, "dollars");
  assert.deepEqual(cents, dollars);
  assert.equal(cents.monthly, 1250 / 12);
  assert.equal(cents.breakEvenRate, 0.13);
  assert.equal(cents.contract?.totalPaid, 4237.50);
  assert.equal(calculate({ price: "0.125" }, "dollars", 20000).monthly, 2500 / 12);
  assert.equal(calculate({ price: "12.5" }, "cents", 0).monthly, null);
  assert.equal(calculate({ price: "12.5" }, "cents", 0).contract, null);
  assert.equal(calculate({ price: "12.5" }, "cents", NaN).breakEvenRate, null);
  assert.equal(calculate({ price: "0" }, "dollars").monthly, 0);
});

test("missing or unsupported provider terms never imply free financing", () => {
  for (const key of Object.keys(fixed) as (keyof ProviderDraft)[]) {
    assert.equal(calculate({ [key]: "" }).contract, null);
    assert.equal(calculate({ [key]: "" }).errors[key], false);
    for (const value of ["-1", "1e3", "NaN", "9".repeat(1000)]) {
      const result = calculate({ [key]: value });
      assert.equal(result.contract, null);
      assert.equal(result.errors[key], true);
    }
  }
  for (const years of ["0", "41", "20.5"]) assert.equal(calculate({ years }).contract, null);
  assert.equal(calculate({ increase: "20.1" }).contract, null);
  assert.equal(calculate({ price: "12.5" }, "dollars").monthly, null);
  assert.equal(calculate({ price: "201" }, "cents").monthly, null);
  assert.equal(calculate({ price: "0", increase: "0", upfront: "0" }).contract?.netSavings, 3900);
  assert.equal(calculate({ price: "125", increase: "0", upfront: "0" }).contract?.firstHigherYear, 1);
});

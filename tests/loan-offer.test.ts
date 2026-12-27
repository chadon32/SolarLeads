import test from "node:test";
import assert from "node:assert/strict";
import { EMPTY_LOAN_OFFER, evaluateLoanOffer } from "../src/lib/loan-offer";

const draft = { ...EMPTY_LOAN_OFFER, payment: "85.25", months: "240", extras: "$2,000.00", cash: "19,500" };

test("fixed loan schedules total actual cents plus separate payments exactly once", () => {
  const { summary, errors } = evaluateLoanOffer(draft, 1200);
  assert.deepEqual(errors, {});
  assert.equal(summary?.total, 22460);
  assert.equal(summary?.cashDifference, 2960);
  assert.equal(summary?.difference, -14.75);
  assert.equal(summary?.change, 0);
  assert.equal(evaluateLoanOffer({ ...draft, cash: "", extras: "0" }, 0).summary?.cashDifference, null);
});

test("a payment change replaces rather than extends the initial schedule", () => {
  const offer = { ...draft, changes: true, initialMonths: "18", later: "120.10" };
  const { summary } = evaluateLoanOffer(offer, 1200);
  assert.equal(summary?.start, 18);
  assert.equal(summary?.total, 30196.70);
  assert.equal(summary?.cashDifference, 10696.70);
  assert.equal(summary?.laterDifference, 20.10);
  assert.equal(summary?.change, 34.85);
  const promo = evaluateLoanOffer({ ...offer, payment: "0", extras: "0" }, 0);
  assert.equal(promo.summary?.total, 26662.2);
  assert.equal(promo.summary?.difference, 0);
  assert.equal(evaluateLoanOffer({ ...offer, changes: false }, 1200).summary?.total, 22460);
});

test("no invented zero for a blank separate amount and no stale result for malformed terms", () => {
  for (const overrides of [
    { months: "0" }, { months: "481" }, { months: "12.5" }, { payment: "-20" }, { payment: "1e4" },
    { payment: "0" }, { payment: "15.125" }, { cash: "$5,50" }, { extras: "" }, { extras: "   " },
    { changes: true }, { changes: true, initialMonths: "240", later: "100" },
    { changes: true, initialMonths: "18", later: "-1" }, { cash: "0" },
  ]) {
    assert.equal(evaluateLoanOffer({ ...draft, ...overrides }, 1200).summary, null, JSON.stringify(overrides));
  }
  assert.deepEqual(evaluateLoanOffer(EMPTY_LOAN_OFFER, 0), { errors: {}, summary: null });
  assert.equal(evaluateLoanOffer({ ...draft, months: "1", payment: ".01", extras: "0" }, NaN).summary?.total, 0.01);
});

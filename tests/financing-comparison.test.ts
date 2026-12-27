import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateLoanScenario,
  compareCashPrices,
  DEFAULT_LOAN_TERMS,
  parseLeasePayment,
} from "../src/lib/financing-comparison";

test("loan totals use unrounded payments and include the deposit once", () => {
  const loan = calculateLoanScenario(21_312, DEFAULT_LOAN_TERMS);
  assert.equal(loan.scheduledLoanPayments, 38_105);
  assert.equal(loan.monthsAfterYear20, 0);
  assert.equal(loan.paymentsAfterYear20, 0);
  assert.equal(loan.interest, 16_793);
  assert.notEqual(loan.totalSolarPayments, Math.round(loan.monthlyLoanPayment) * 240);
  const down = calculateLoanScenario(21_312, { ...DEFAULT_LOAN_TERMS, downPaymentPct: 20 });
  assert.equal(down.downPaymentAmount, 4_262);
  assert.equal(down.totalSolarPayments, 21_312 + down.interest);
  assert.ok(down.interest < loan.interest);
  const zero = calculateLoanScenario(10_000, { downPaymentPct: 30, loanRate: 0, loanTermYears: 25 });
  assert.equal(zero.interest, 0);
  assert.equal(zero.totalSolarPayments, 10_000);
  assert.equal(zero.monthsAfterYear20, 60);
  assert.equal(zero.paymentsAfterYear20, 1_400);
  const longLoan = calculateLoanScenario(21_312, { ...DEFAULT_LOAN_TERMS, loanTermYears: 25 });
  assert.equal(Math.round(longLoan.monthlyLoanPayment * 240) + longLoan.paymentsAfterYear20, longLoan.scheduledLoanPayments);
});

test("lease comparisons distinguish a free payment from missing or invalid input", () => {
  assert.equal(parseLeasePayment("0"), 0);
  assert.equal(parseLeasePayment(" 122.55 "), 122.55);
  assert.equal(parseLeasePayment(".5"), 0.5);
  for (const input of ["", "  ", "-20", "20.551", "1e8", "NaN", "$25", "999999999", "6.3 cents"]) {
    assert.equal(parseLeasePayment(input), null);
  }
});

test("cash examples straddle break-even and never compound base savings", () => {
  const { scenarios, breakEvenPrice } = compareCashPrices({
    annualSavings: 1167, monthlyBill: 200, watts: 9600, inverterAdderPerWatt: 0, batteryCost: 0,
  });
  assert.equal(breakEvenPrice, 23_340);
  assert.deepEqual(scenarios.map(({ price, net }) => [price, net]), [
    [18_144, 5196], [21_312, 2028], [24_576, -1236],
  ]);
});

test("cash examples use exact nameplate watts and include inverter and battery once", () => {
  const { scenarios, breakEvenPrice } = compareCashPrices({
    annualSavings: 0, monthlyBill: 14, watts: 7 * 415, inverterAdderPerWatt: 0.09, batteryCost: 10_000,
  });
  assert.equal(scenarios[1].price, 16_711);
  assert.equal(breakEvenPrice, 0);
  for (const { price, net } of scenarios) assert.equal(net, -price);
});

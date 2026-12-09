import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeStatement } from "../src/bill.js";

const page = (number, ...lines) => ({ number, lines });

test("keeps payments, adjustments, and the explicit balance separate", () => {
  const { amounts } = analyzeStatement([page(1,
    "Total charges: $1200.00", "Adjustments: ($450.00)",
    "Insurance paid: $500.00", "Patient payments: $100.00", "Amount due: $150.00")]);
  assert.deepEqual(amounts.map(field => field.cents), [15000, 120000, -45000, 50000, 10000]);
  assert.deepEqual(amounts[0].evidence[0], { page: 1, line: 5, text: "Amount due: $150.00", cents: 15000 });
});

test("preserves an explicit zero and credits", () => {
  assert.equal(analyzeStatement([page(1, "Balance due: $0.00")]).amounts[0].cents, 0);
  assert.equal(analyzeStatement([page(1, "Balance due: -$1,200.00")]).amounts[0].cents, -120000);
});

test("does not turn dates, prior balances, or unlabeled amounts into the amount due", () => {
  const report = analyzeStatement([page(1, "Date of service 03/28/2013", "Previous balance due: $20.00", "$200.00")]);
  assert.equal(report.amounts[0].status, "missing");
  assert.equal(analyzeStatement([page(1, "Balance due: 03/28/2013")]).amounts[0].status, "review");
});

test("retains conflicting amounts and page references for review", () => {
  const { amounts } = analyzeStatement([page(1, "Amount due $30.00"), page(2, "Amount due $40.00")]);
  assert.equal(amounts[0].status, "review");
  assert.deepEqual(amounts[0].evidence.map(item => item.page), [1, 2]);
});

test("does not present an EOB amount as a provider balance", () => {
  const report = analyzeStatement([page(1, "Explanation of Benefits", "Balance due: $30.00")]);
  assert.equal(report.isEob, true);
  assert.equal(report.amounts[0].status, "review");
});

test("flags unreadable pages", () => {
  assert.equal(analyzeStatement([page(1), page(2, "8 9 0")]).readable, false);
  const report = analyzeStatement([page(1, "Balance due: $20.00"), page(2)]);
  assert.equal(report.partial, true);
  assert.equal(report.amounts[0].status, "review");
});

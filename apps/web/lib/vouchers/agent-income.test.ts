import assert from "node:assert/strict";
import test from "node:test";
import { parseAgentIncomeMetrics } from "./agent-income.ts";

const fixture = {
  period: "week",
  periodStart: "2026-12-28T00:00:00+03:00",
  incomeTzs: 1500,
  usedVouchers: 2,
  days: [
    { day: "2026-12-29", usedVouchers: 1, incomeTzs: 1000 },
    { day: "2026-12-28", usedVouchers: 1, incomeTzs: 500 },
  ],
};

test("agent income accepts ordered daily totals and a measured zero", () => {
  assert.deepEqual(parseAgentIncomeMetrics(fixture), fixture);
  const zero = {
    period: "day",
    periodStart: "2026-12-28T00:00:00+03:00",
    incomeTzs: 0,
    usedVouchers: 0,
    days: [{ day: "2026-12-28", usedVouchers: 0, incomeTzs: 0 }],
  };
  assert.deepEqual(parseAgentIncomeMetrics(zero), zero);
});

test("agent income rejects contradictory, duplicate and invalid daily rows", () => {
  for (const value of [
    { ...fixture, incomeTzs: 1400 },
    { ...fixture, usedVouchers: 3 },
    { ...fixture, days: [fixture.days[0], fixture.days[0]] },
    { ...fixture, days: [{ day: "2026-02-30", usedVouchers: 2, incomeTzs: 1500 }] },
    { ...fixture, period: "year" },
    { ...fixture, days: [{ day: "2026-12-28", usedVouchers: 0, incomeTzs: 1500 }] },
  ])
    assert.equal(parseAgentIncomeMetrics(value), null);
});

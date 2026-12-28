import assert from "node:assert/strict";
import test from "node:test";
import { parseOverviewPeriodMetrics } from "./overview-period-metrics.ts";

const fixture = {
  period: "day",
  periodStart: "2026-12-27T00:00:00+03:00",
  revenueTzs: 1500,
  mobileRevenueTzs: 500,
  voucherRevenueTzs: 1000,
  totalUsers: 2,
  downloadBytes: 1_000_000,
  uploadBytes: 250_000,
  dataTrackedSince: "2026-12-27T08:00:00+03:00",
};

test("period metrics preserve measured zero rather than treating it as missing", () => {
  assert.deepEqual(
    parseOverviewPeriodMetrics({
      ...fixture,
      revenueTzs: 0,
      mobileRevenueTzs: 0,
      voucherRevenueTzs: 0,
      totalUsers: 0,
      downloadBytes: 0,
      uploadBytes: 0,
      dataTrackedSince: null,
    }),
    {
      ...fixture,
      revenueTzs: 0,
      mobileRevenueTzs: 0,
      voucherRevenueTzs: 0,
      totalUsers: 0,
      downloadBytes: 0,
      uploadBytes: 0,
      dataTrackedSince: null,
      agentVoucherIncomeTzs: null,
      agentVoucherIncome: null,
    },
  );
});

test("agent voucher income reconciles to the period voucher total", () => {
  const input = {
    ...fixture,
    agentVoucherIncomeTzs: 800,
    agentVoucherIncome: [
      {
        membershipId: "agent-one",
        name: "Agent One",
        status: "active",
        usedVouchers: 2,
        incomeTzs: 800,
      },
      {
        membershipId: "agent-two",
        name: "Agent Two",
        status: "removed",
        usedVouchers: 0,
        incomeTzs: 0,
      },
    ],
  };
  assert.deepEqual(parseOverviewPeriodMetrics(input), input);
  assert.equal(parseOverviewPeriodMetrics({ ...input, agentVoucherIncomeTzs: 1001 }), null);
  assert.equal(parseOverviewPeriodMetrics({ ...input, agentVoucherIncomeTzs: 700 }), null);
  assert.equal(
    parseOverviewPeriodMetrics({
      ...input,
      agentVoucherIncome: [input.agentVoucherIncome[0], input.agentVoucherIncome[0]],
    }),
    null,
  );
});

test("period metrics reject missing, impossible or contradictory totals", () => {
  for (const invalid of [
    { ...fixture, period: "year" },
    { ...fixture, totalUsers: -1 },
    { ...fixture, downloadBytes: "1000" },
    { ...fixture, dataTrackedSince: "not a date" },
    { ...fixture, revenueTzs: 1499 },
  ])
    assert.equal(parseOverviewPeriodMetrics(invalid), null);
});

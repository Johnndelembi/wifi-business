import assert from "node:assert/strict";
import test from "node:test";
import { parseVoucherDateFilter } from "./date-filter.ts";

test("voucher date ranges cover whole Tanzania calendar days", () => {
  assert.deepEqual(parseVoucherDateFilter("created", "2026-12-27", "2026-12-27"), {
    dateType: "created",
    from: "2026-12-26T21:00:00.000Z",
    to: "2026-12-27T21:00:00.000Z",
  });
  assert.deepEqual(parseVoucherDateFilter("used", "", "2026-12-27"), {
    dateType: "used",
    from: null,
    to: "2026-12-27T21:00:00.000Z",
  });
  assert.deepEqual(parseVoucherDateFilter(undefined, undefined, undefined), {
    dateType: "created",
    from: null,
    to: null,
  });
});

test("voucher date filters reject invalid types, calendar dates and reversed ranges", () => {
  for (const [dateType, from, to] of [
    ["redeemed", "2026-12-27", "2026-12-27"],
    ["created", "2026-02-30", "2026-03-01"],
    ["used", "2026-12-28", "2026-12-27"],
    ["used", 20261227, ""],
    ["used", "", {}],
  ])
    assert.equal(parseVoucherDateFilter(dateType, from, to), null);
});

import assert from "node:assert/strict";
import test from "node:test";
import { deviceVisitBuckets } from "./device-visit-chart.ts";

test("device visits use Dar es Salaam calendar days and include zero days", () => {
  const buckets = deviceVisitBuckets(
    ["2026-12-25T20:59:59Z", "2026-12-25T21:00:00Z", "2026-12-26T08:00:00Z"],
    7,
    new Date("2026-12-26T12:00:00Z"),
  );
  assert.equal(buckets.length, 7);
  assert.deepEqual(buckets.slice(-2), [
    { day: "2026-12-25", count: 1 },
    { day: "2026-12-26", count: 2 },
  ]);
  assert.equal(
    buckets.slice(0, -2).every((bucket) => bucket.count === 0),
    true,
  );
});

test("month includes thirty days and ignores future or invalid starts", () => {
  const buckets = deviceVisitBuckets(
    ["2026-11-27T00:00:00Z", "2026-11-26T00:00:00Z", "invalid", "2026-12-28T00:00:00Z"],
    30,
    new Date("2026-12-26T12:00:00Z"),
  );
  assert.equal(buckets.length, 30);
  assert.deepEqual(buckets[0], { day: "2026-11-27", count: 1 });
  assert.equal(
    buckets.reduce((sum, bucket) => sum + bucket.count, 0),
    1,
  );
});

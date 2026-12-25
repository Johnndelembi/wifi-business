import assert from "node:assert/strict";
import { test } from "node:test";
import { schedulerProof, schedulerProofAllowed } from "./scheduler-proof.ts";

const origin = "https://example.com";

test("scheduler challenge proof matches the shared HMAC protocol", () => {
  assert.equal(
    schedulerProof("a".repeat(64), "s".repeat(32), origin),
    "857363a31740c1f4d56026aa6eb8cc26a7dc024157e44c59ed29fd1e99b3cef4",
  );
});

test("rejects malformed challenges and weak or missing secrets", () => {
  assert.equal(schedulerProof("a".repeat(63), "s".repeat(32), origin), null);
  assert.equal(schedulerProof("G".repeat(64), "s".repeat(32), origin), null);
  assert.equal(schedulerProof("A".repeat(64), "s".repeat(32), origin), null);
  assert.equal(schedulerProof("a".repeat(64), "s".repeat(31), origin), null);
});

test("proofs are restricted to an explicitly configured public origin", () => {
  assert.notEqual(
    schedulerProof("a".repeat(64), "s".repeat(32), origin),
    schedulerProof("a".repeat(64), "s".repeat(32), "https://other.example.com"),
  );
  assert.equal(schedulerProofAllowed(origin, "preview", origin), false);
  assert.equal(schedulerProofAllowed(origin, "production", undefined), true);
  assert.equal(schedulerProofAllowed(origin, undefined, undefined), false);
  assert.equal(schedulerProofAllowed(origin, undefined, origin), true);
  assert.equal(schedulerProofAllowed("http://192.168.0.1:3006", "production", undefined), false);
});

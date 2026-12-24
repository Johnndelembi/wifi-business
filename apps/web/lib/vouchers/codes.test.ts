import assert from "node:assert/strict";
import { test } from "node:test";
import { openCredential, sealCredential } from "../credentials.ts";
import { generateVoucherCode, sessionTokenHash, voucherDigest } from "./codes.ts";

process.env.ENCRYPTION_KEY = "invented-test-encryption-secret-at-least-32-characters";
test("voucher codes are six numeric characters", () => {
  for (let i = 0; i < 100; i += 1) assert.match(generateVoucherCode(), /^[0-9]{6}$/);
});
test("voucher lookup preserves leading zeros and account scope", () => {
  assert.notEqual(voucherDigest("account-one", "000123"), voucherDigest("account-two", "000123"));
  assert.notEqual(voucherDigest("account-one", "000123"), voucherDigest("account-one", "000124"));
  assert.equal(voucherDigest("account-one", "000123"), voucherDigest("account-one", "000123"));
});
test("stored credentials round-trip without plaintext in the envelope", () => {
  const sealed = sealCredential("000123");
  assert.equal(openCredential(sealed), "000123");
  assert.equal(sealed.includes("000123"), false);
});
test("credential envelopes reject invalid input", () => {
  assert.throws(() => openCredential("invalid"));
});
test("session tokens use a consistent database bytea encoding", () => {
  assert.match(sessionTokenHash("invented-token"), /^\\x[0-9a-f]{64}$/);
});

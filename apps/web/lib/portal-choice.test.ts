import assert from "node:assert/strict";
import test from "node:test";
import { activePortalChoice } from "./portal-choice.ts";

test("portal choice stays selected when visible and falls back when hidden", () => {
  assert.equal(activePortalChoice("voucher", true, true), "voucher");
  assert.equal(activePortalChoice("buy", true, true), "buy");
  assert.equal(activePortalChoice("voucher", false, true), "buy");
  assert.equal(activePortalChoice("buy", true, false), "voucher");
  assert.equal(activePortalChoice("voucher", false, false), null);
  assert.equal(activePortalChoice("buy", false, false), null);
});

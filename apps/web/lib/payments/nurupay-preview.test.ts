import assert from "node:assert/strict";
import { test } from "node:test";
import { NuruPayClient } from "./nurupay.ts";

test("preview rejects live NuruPay credentials but accepts test credentials", (t) => {
  const previous = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "preview";
  t.after(() => {
    if (previous === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previous;
  });
  assert.throws(() => new NuruPayClient("np_live_sk_fixture", "fixture"), /test credentials/);
  assert.equal(new NuruPayClient("np_test_sk_fixture", "fixture").mode(), "test");
});

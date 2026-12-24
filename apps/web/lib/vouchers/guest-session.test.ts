import assert from "node:assert/strict";
import { test } from "node:test";
import {
  newVoucherSessionToken,
  readVoucherSession,
  removeVoucherSession,
  saveVoucherSession,
} from "./guest-session.ts";

test("local HTTP voucher sessions use 32 random bytes without requiring randomUUID", () => {
  const token = newVoucherSessionToken((bytes) => {
    assert.equal(bytes.length, 32);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = index;
    return bytes;
  });
  assert.equal(token, "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f");
  assert.match(newVoucherSessionToken(), /^[0-9a-f]{64}$/);
});
test("voucher retry secrets survive permitted storage and reject malformed saved values", () => {
  const values = new Map<string, string>();
  const store: Storage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
  const token = newVoucherSessionToken();
  saveVoucherSession("fixture", token, store);
  assert.equal(readVoucherSession("fixture", store), token);
  removeVoucherSession("fixture", store);
  assert.equal(readVoucherSession("fixture", store), null);
  values.set("fixture", "invalid");
  assert.equal(readVoucherSession("fixture", store), null);
});
test("blocked captive-browser storage does not break voucher input or submission", () => {
  const denied = () => {
    throw new Error("Storage denied by captive browser");
  };
  const store: Storage = {
    length: 0,
    clear: denied,
    getItem: denied,
    key: denied,
    removeItem: denied,
    setItem: denied,
  };
  assert.equal(readVoucherSession("fixture", store), null);
  assert.doesNotThrow(() => saveVoucherSession("fixture", "a".repeat(64), store));
  assert.doesNotThrow(() => removeVoucherSession("fixture", store));
  assert.equal(readVoucherSession("fixture", null), null);
  assert.doesNotThrow(() => saveVoucherSession("fixture", "a".repeat(64), null));
});

test("a denied sessionStorage property is handled before any storage method is called", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage") ?? null;
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    get() {
      throw new Error("Storage access denied");
    },
  });
  try {
    assert.equal(readVoucherSession("fixture"), null);
    assert.doesNotThrow(() => saveVoucherSession("fixture", "a".repeat(64)));
    assert.doesNotThrow(() => removeVoucherSession("fixture"));
  } finally {
    if (original === null) Reflect.deleteProperty(globalThis, "sessionStorage");
    else Object.defineProperty(globalThis, "sessionStorage", original);
  }
});

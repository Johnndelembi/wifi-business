import assert from "node:assert/strict";
import { test } from "node:test";
import { type DirectAdoption, directAdoption, OmadaSetupNeeded } from "./direct-adoption.ts";
import { OmadaError, OmadaWaiting } from "./omada-api.ts";
import { controllerInformHost, stickerMac, stickerSerial } from "./registration.ts";

const address = "AA:00:00:00:00:01",
  serial = "FIXTURESERIAL01",
  now = Date.parse("2026-12-23T12:00:00Z");
function fixture(device: Record<string, unknown> | null, code: number | null = 0) {
  const calls: string[] = [];
  const api = {
    async devices() {
      calls.push("inventory");
      return device === null ? [] : [device];
    },
    async startAdoption() {
      calls.push("adopt");
    },
    async adoptionResult() {
      calls.push("result");
      return code;
    },
  };
  const state: DirectAdoption = {
    serialNumber: serial,
    registeredMac: address,
    informConfirmed: true,
    startedAt: null,
    username: "fixture",
    password: "FixtureOnly!",
    retryFailed: false,
  };
  const run = (overrides: Partial<DirectAdoption> = {}) =>
    directAdoption(
      api,
      "fixture-site",
      { ...state, ...overrides },
      async (mac) => {
        assert.equal(mac, address);
        calls.push("persist");
      },
      now,
    );
  return { run, calls, api, state };
}
const pending = { mac: address, status: 2, detailStatus: 20 };
const recent = new Date(now - 30_000).toISOString(),
  old = new Date(now - 180_000).toISOString();

test("sticker identifiers normalize without accepting multicast, zero or malformed MACs", () => {
  for (const value of ["aa-00-00-00-00-01", "AA0000000001", address])
    assert.equal(stickerMac(value), address);
  for (const value of [null, "00:00:00:00:00:00", "FF:FF:FF:FF:FF:FF", "01:00:00:00:00:01", "bad"])
    assert.equal(stickerMac(value), null);
  assert.equal(stickerSerial(" fixture-serial01 "), serial);
  assert.equal(stickerSerial("too!short"), null);
});
test("advertised controller hosts exclude app URLs and loopback addresses", () => {
  assert.equal(controllerInformHost("controller.example.com"), "controller.example.com");
  assert.equal(controllerInformHost("192.0.2.10"), "192.0.2.10");
  for (const value of [
    null,
    "localhost",
    "127.0.0.1",
    "https://example.com/path",
    "999.1.1.1",
    "a..example",
    "user@example.com",
  ])
    assert.equal(controllerInformHost(value), null);
});
test("a serial-only registration can locate the exact AP without a MAC", async () => {
  const f = fixture({ ...pending, sn: serial });
  await assert.rejects(f.run({ registeredMac: null }), OmadaWaiting);
  assert.deepEqual(f.calls, ["inventory", "persist", "adopt"]);
});
test("serial-only discovery never adopts a random globally visible Pending AP", async () => {
  const f = fixture(pending);
  await assert.rejects(
    f.run({ registeredMac: null }),
    (error) => error instanceof OmadaSetupNeeded && error.stage === "needs_mac",
  );
  assert.deepEqual(f.calls, ["inventory"]);
});
test("discovery starts while waiting for the owner to save the Inform URL", async () => {
  const f = fixture(pending);
  await assert.rejects(
    f.run({ informConfirmed: false }),
    (error) => error instanceof OmadaSetupNeeded && error.stage === "awaiting_inform",
  );
  assert.deepEqual(f.calls, ["inventory"]);
});
test("a discovered MAC never grants ownership without AP authentication", async () => {
  const f = fixture(pending);
  await assert.rejects(
    f.run({ username: null, password: null }),
    (error) => error instanceof OmadaSetupNeeded && error.stage === "needs_credentials",
  );
  assert.deepEqual(f.calls, ["inventory"]);
});
test("the vendor command follows persisted attempt storage and reports waiting", async () => {
  const f = fixture(pending);
  await assert.rejects(f.run(), OmadaWaiting);
  assert.deepEqual(f.calls, ["inventory", "persist", "adopt"]);
});
test("a storage failure prevents the adoption command", async () => {
  const f = fixture(pending);
  await assert.rejects(
    directAdoption(
      f.api,
      "fixture-site",
      f.state,
      async () => {
        throw new Error("Fixture storage failure");
      },
      now,
    ),
    /storage failure/,
  );
  assert.deepEqual(f.calls, ["inventory"]);
});
test("an ambiguous attempt resumes observation without resending adoption", async () => {
  const f = fixture({ ...pending, detailStatus: 22 }, -39005);
  await assert.rejects(f.run({ startedAt: recent }), OmadaWaiting);
  assert.deepEqual(f.calls, ["inventory", "result"]);
});
test("a stuck adopting state stops after five minutes without another command", async () => {
  const f = fixture({ ...pending, detailStatus: 22 }, -39005);
  await assert.rejects(
    f.run({ startedAt: new Date(now - 301_000).toISOString(), retryFailed: true }),
    (error) => error instanceof OmadaError && error.message.includes("five minutes"),
  );
  assert.deepEqual(f.calls, ["inventory", "result"]);
});
test("a stale not-connected result remains waiting during the asynchronous transition", async () => {
  const f = fixture(pending, -39005);
  await assert.rejects(f.run({ startedAt: recent, retryFailed: true }), OmadaWaiting);
  assert.deepEqual(f.calls, ["inventory", "result"]);
});
test("wrong credentials produce a safe actionable failure and no worker resubmission", async () => {
  const f = fixture(pending, -39003);
  await assert.rejects(
    f.run({ startedAt: old }),
    (error) =>
      error instanceof OmadaError &&
      error.code === -39003 &&
      error.message.includes("username or password") &&
      !error.message.includes("FixtureOnly"),
  );
  assert.deepEqual(f.calls, ["inventory", "result"]);
});
test("only a deliberate retry may restart a confirmed failed attempt", async () => {
  const f = fixture(pending, -39003);
  await assert.rejects(f.run({ startedAt: old, retryFailed: true }), OmadaWaiting);
  assert.deepEqual(f.calls, ["inventory", "result", "persist", "adopt"]);
});
test("serial conflicts and devices managed elsewhere stop before any adoption command", async () => {
  for (const device of [
    { ...pending, sn: "OTHERSERIAL01" },
    { ...pending, detailStatus: 26 },
    { mac: address, status: 1, site: "other-site" },
  ]) {
    const f = fixture(device);
    await assert.rejects(f.run(), OmadaError);
    assert.deepEqual(f.calls, ["inventory"]);
  }
});
test("an existing managed AP cannot be claimed merely by entering its MAC", async () => {
  const f = fixture({ mac: address, status: 1 });
  await assert.rejects(f.run(), /without a verified HashiNet registration/);
  assert.deepEqual(f.calls, ["inventory"]);
});
test("success requires both adoption result and a non-Pending device in the site", async () => {
  const f = fixture(pending, 0);
  await assert.rejects(f.run({ startedAt: recent }), OmadaWaiting);
  const connected = { mac: address, status: 1, detailStatus: 14, site: "fixture-site" };
  const good = fixture(connected, 0);
  assert.deepEqual(await good.run({ startedAt: recent }), connected);
  assert.deepEqual(good.calls, ["inventory", "result"]);
});

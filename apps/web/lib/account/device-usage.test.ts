import assert from "node:assert/strict";
import test from "node:test";
import {
  currentDeviceReading,
  formatByteCount,
  formatDataBytes,
  formatDataCap,
} from "./device-usage.ts";

const client = {
  active: true,
  mac: "10-00-00-00-00-01",
  apMac: "20-00-00-00-00-01",
  ssid: "Guest",
  name: "Lobby phone",
  trafficDown: 1_250_000_000,
  trafficUp: 300_000_000,
};

test("usage accepts only one active client on the exact AP and SSID", () => {
  assert.deepEqual(
    currentDeviceReading([client], "10:00:00:00:00:01", "20:00:00:00:00:01", "Guest"),
    {
      deviceName: "Lobby phone",
      usage: { downloadBytes: 1_250_000_000, uploadBytes: 300_000_000 },
    },
  );
  assert.deepEqual(
    currentDeviceReading(
      [{ ...client, active: false }],
      "10:00:00:00:00:01",
      "20:00:00:00:00:01",
      "Guest",
    ),
    { deviceName: "Lobby phone", usage: null },
  );
  for (const variant of [
    { ...client, mac: "10-00-00-00-00-02" },
    { ...client, apMac: "20-00-00-00-00-02" },
    { ...client, ssid: "Other" },
  ])
    assert.equal(
      currentDeviceReading([variant], "10:00:00:00:00:01", "20:00:00:00:00:01", "Guest"),
      null,
    );
  assert.equal(
    currentDeviceReading([client, client], "10:00:00:00:00:01", "20:00:00:00:00:01", "Guest"),
    null,
  );
});

test("missing or invalid counters cannot be mistaken for zero usage", () => {
  for (const value of [undefined, -1, 1.5, "1000", Number.MAX_SAFE_INTEGER + 1])
    assert.deepEqual(
      currentDeviceReading(
        [{ ...client, trafficDown: value }],
        "10:00:00:00:00:01",
        "20:00:00:00:00:01",
        "Guest",
      ),
      { deviceName: "Lobby phone", usage: null },
    );
});

test("device name falls back to hostname and ignores empty or generic names", () => {
  assert.equal(
    currentDeviceReading(
      [{ ...client, name: "Unknown", hostName: "Guest tablet" }],
      "10:00:00:00:00:01",
      "20:00:00:00:00:01",
      "Guest",
    )?.deviceName,
    "Guest tablet",
  );
});

test("usage and optional cap display in decimal MB or GB", () => {
  assert.equal(formatDataBytes(0), "0 MB");
  assert.equal(formatDataBytes(1000), "<0.01 MB");
  assert.equal(formatDataBytes(125_000_000), "125 MB");
  assert.equal(formatDataBytes(1_550_000_000), "1.55 GB");
  assert.equal(formatDataCap(500), "500 MB");
  assert.equal(formatDataCap(2500), "2.5 GB");
  assert.equal(formatByteCount(1_250_000_000), "1,250,000,000 bytes");
});

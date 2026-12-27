import assert from "node:assert/strict";
import { test } from "node:test";
import { clientObservations } from "./client-observations.ts";

const ap = "AA:00:00:00:00:01";
const ssid = "Fixture Guest";
const client = {
  mac: "10-00-00-00-00-01",
  apMac: ap.replaceAll(":", "-"),
  ssid,
  active: true,
  rssi: -76,
  signalLevel: 45,
  trafficDown: 1_200_000,
  trafficUp: 300_000,
};
test("observations use actual signed RSSI rather than a signal percentage", () => {
  assert.deepEqual(clientObservations([client], ap, ssid), [
    {
      mac: "10:00:00:00:00:01",
      ssid,
      rssiDbm: -76,
      authStatus: null,
      downloadBytes: 1_200_000,
      uploadBytes: 300_000,
    },
  ]);
});
test("inactive clients, another AP, another SSID and invalid addresses are excluded", () => {
  assert.deepEqual(
    clientObservations(
      [
        { ...client, active: false },
        { ...client, apMac: "AA:00:00:00:00:02" },
        { ...client, ssid: "Another Guest" },
        { ...client, mac: "invalid" },
      ],
      ap,
      ssid,
    ),
    [],
  );
});
test("missing or unsupported RSSI stays unknown without inventing a dBm value", () => {
  for (const rssi of [null, "-76", 76, 0, -128, -76.5, Number.NaN]) {
    assert.equal(clientObservations([{ ...client, rssi }], ap, ssid)[0]?.rssiDbm, null);
  }
});
test("invalid traffic counters remain unavailable instead of becoming zero", () => {
  for (const trafficDown of [undefined, -1, 1.5, "1000", Number.MAX_SAFE_INTEGER + 1])
    assert.equal(
      clientObservations([{ ...client, trafficDown }], ap, ssid)[0]?.downloadBytes,
      null,
    );
});

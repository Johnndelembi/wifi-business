type Client = Record<string, unknown>;
export type ClientObservation = {
  mac: string;
  ssid: string;
  rssiDbm: number | null;
  authStatus: number | null;
  downloadBytes: number | null;
  uploadBytes: number | null;
};

function mac(value: unknown) {
  if (typeof value !== "string") return null;
  const normalized = value.replaceAll("-", ":").toUpperCase();
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(normalized) ? normalized : null;
}

function bytes(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** RSSI is a signed dBm reading; Omada's signalLevel percentage is a different measurement. */
export function clientObservations(clients: Client[], apMac: string, ssid: string) {
  const expectedAp = mac(apMac);
  if (expectedAp === null) return [];
  const result = new Map<string, ClientObservation>();
  for (const client of clients) {
    const address = mac(client.mac);
    if (
      client.active !== true ||
      address === null ||
      mac(client.apMac) !== expectedAp ||
      client.ssid !== ssid
    )
      continue;
    const rssiDbm =
      typeof client.rssi === "number" &&
      Number.isInteger(client.rssi) &&
      client.rssi >= -127 &&
      client.rssi < 0
        ? client.rssi
        : null;
    result.set(address, {
      mac: address,
      ssid,
      rssiDbm,
      authStatus:
        typeof client.authStatus === "number" && Number.isInteger(client.authStatus)
          ? client.authStatus
          : null,
      downloadBytes: bytes(client.trafficDown),
      uploadBytes: bytes(client.trafficUp),
    });
  }
  return [...result.values()];
}

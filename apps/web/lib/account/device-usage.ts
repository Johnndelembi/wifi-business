type Client = Record<string, unknown>;

type DeviceUsage = { downloadBytes: number; uploadBytes: number };
export type DeviceReading = { deviceName: string | null; usage: DeviceUsage | null };

function mac(value: unknown) {
  if (typeof value !== "string") return null;
  const normalized = value.replaceAll("-", ":").toUpperCase();
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(normalized) ? normalized : null;
}

function bytes(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function name(client: Client) {
  for (const value of [client.name, client.hostName, client.systemName]) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (
      trimmed.length > 0 &&
      trimmed.length <= 100 &&
      [...trimmed].every((character) => {
        const code = character.codePointAt(0) ?? 0;
        return code >= 32 && code !== 127;
      }) &&
      !/^(unknown|n\/a)$/i.test(trimmed)
    )
      return trimmed;
  }
  return null;
}

/** Omada counters describe the current WiFi client connection, not a stored entitlement total. */
export function currentDeviceReading(
  clients: Client[],
  deviceMac: string,
  accessPointMac: string,
  ssid: string,
): DeviceReading | null {
  const expectedDevice = mac(deviceMac);
  const expectedAp = mac(accessPointMac);
  if (expectedDevice === null || expectedAp === null || ssid.length === 0) return null;

  const matches = clients.filter(
    (client) =>
      mac(client.mac) === expectedDevice &&
      mac(client.apMac) === expectedAp &&
      client.ssid === ssid,
  );
  if (matches.length !== 1) return null;
  const client = matches[0];
  const downloadBytes = bytes(client.trafficDown);
  const uploadBytes = bytes(client.trafficUp);
  return {
    deviceName: name(client),
    usage:
      client.active === true &&
      downloadBytes !== null &&
      uploadBytes !== null &&
      Number.isSafeInteger(downloadBytes + uploadBytes)
        ? { downloadBytes, uploadBytes }
        : null,
  };
}

/** Package caps use decimal MB, so usage and cap use the same scale. */
export function formatDataBytes(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) return "—";
  if (value === 0) return "0 MB";
  if (value < 10_000) return "<0.01 MB";
  const divisor = value >= 1_000_000_000 ? 1_000_000_000 : 1_000_000;
  const unit = divisor === 1_000_000_000 ? "GB" : "MB";
  return `${new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value / divisor)} ${unit}`;
}

export function formatDataCap(megabytes: number) {
  return formatDataBytes(megabytes * 1_000_000);
}

export function formatByteCount(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) return "—";
  return `${new Intl.NumberFormat("en").format(value)} ${value === 1 ? "byte" : "bytes"}`;
}

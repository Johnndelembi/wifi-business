/** Owner-entered identifiers are inventory data, not proof of adoption. */
export function stickerMac(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const compact = value.trim().replaceAll(/[:-]/g, "").toUpperCase();
  if (!/^[0-9A-F]{12}$/.test(compact)) return null;
  if (compact === "000000000000" || (Number.parseInt(compact.slice(0, 2), 16) & 1) !== 0)
    return null;
  return compact.match(/.{2}/g)?.join(":") ?? null;
}

export function stickerSerial(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const serial = value.trim().toUpperCase().replaceAll("-", "");
  return /^[A-Z0-9]{8,64}$/.test(serial) ? serial : null;
}

/** Only a host/IP is advertised; never invent an Omada site URL or use the app URL. */
export function controllerInformHost(value: string | null): string | null {
  if (value === null) return null;
  const host = value.trim();
  if (
    host.length === 0 ||
    host.length > 253 ||
    !/^[a-z0-9.-]+$/i.test(host) ||
    host.startsWith(".") ||
    host.endsWith(".") ||
    host.includes("..") ||
    ["localhost", "0.0.0.0"].includes(host.toLowerCase()) ||
    host.startsWith("127.")
  )
    return null;
  const labels = host.split(".");
  if (
    labels.length < 2 ||
    labels.some((part) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part))
  )
    return null;
  if (/^[0-9.]+$/.test(host) && (labels.length !== 4 || labels.some((p) => Number(p) > 255)))
    return null;
  return host;
}

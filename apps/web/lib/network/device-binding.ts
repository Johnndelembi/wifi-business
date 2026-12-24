import { isIP } from "node:net";
import { stickerMac } from "./registration.ts";

export function bindingDevice(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const mac = stickerMac(row.mac);
  const ip = typeof row.ip === "string" ? row.ip.trim() : "";
  if (
    mac === null ||
    isIP(ip) !== 4 ||
    ip.startsWith("127.") ||
    ip === "0.0.0.0" ||
    ip === "255.255.255.255"
  )
    return null;
  return { mac, ip };
}

import { isIP } from "node:net";

export type OmadaPortalContext = {
  clientMac: string;
  clientIp: string;
  apMac: string;
  ssidName: string;
  radioId: 0 | 1;
  siteId: string;
  timestampMs: number;
};

const MAC_ADDRESS = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
const SAFE_SITE_ID = /^[a-z0-9_-]{1,128}$/i;
const MAX_CONTEXT_AGE_MS = 10 * 60_000;
const MAX_FUTURE_SKEW_MS = 60_000;

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value.trim() : null;
}

function integer(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
  }
  return null;
}

function validatedContext(value: unknown, nowMs: number): OmadaPortalContext | null {
  const row = object(value);
  if (row === null) return null;

  const clientMac = text(row.clientMac)?.replaceAll("-", ":") ?? null;
  const clientIp = text(row.clientIp);
  const apMac = text(row.apMac)?.replaceAll("-", ":") ?? null;
  const ssidName = text(row.ssidName);
  const radioId = integer(row.radioId);
  const siteId = text(row.siteId);
  const timestampMs = integer(row.timestampMs);

  if (
    clientMac === null ||
    !MAC_ADDRESS.test(clientMac) ||
    clientIp === null ||
    isIP(clientIp) === 0 ||
    apMac === null ||
    !MAC_ADDRESS.test(apMac) ||
    ssidName === null ||
    ssidName.length === 0 ||
    Buffer.byteLength(ssidName, "utf8") > 32 ||
    ssidName.split("").some((character) => {
      const code = character.charCodeAt(0);
      return code < 32 || code === 127;
    }) ||
    (radioId !== 0 && radioId !== 1) ||
    siteId === null ||
    !SAFE_SITE_ID.test(siteId) ||
    timestampMs === null ||
    timestampMs <= 0 ||
    timestampMs > nowMs + MAX_FUTURE_SKEW_MS ||
    timestampMs < nowMs - MAX_CONTEXT_AGE_MS
  ) {
    return null;
  }

  return {
    clientMac: clientMac.toUpperCase(),
    clientIp,
    apMac: apMac.toUpperCase(),
    ssidName,
    radioId,
    siteId,
    timestampMs,
  };
}

export function parseOmadaPortalQuery(value: unknown, nowMs = Date.now()) {
  const row = object(value);
  if (row === null) return null;
  return validatedContext(
    {
      clientMac: row.clientMac,
      clientIp: row.clientIp,
      apMac: row.apMac,
      ssidName: row.ssidName,
      radioId: row.radioId,
      siteId: row.site,
      timestampMs: row.t,
    },
    nowMs,
  );
}

export function parseOmadaPortalContext(value: unknown, nowMs = Date.now()) {
  return validatedContext(value, nowMs);
}

export type PortalAccessPoint = { siteId: string; apMac: string; ssidName: string };

/** Redirect/header values are discovery hints. The controller must confirm an exact live match. */
export async function resolveControllerPortalContext(
  query: unknown,
  requestIp: string | null,
  accessPoints: PortalAccessPoint[],
  clients: (siteId: string) => Promise<Record<string, unknown>[]>,
  nowMs = Date.now(),
): Promise<OmadaPortalContext | null> {
  const row = object(query) ?? {},
    parsed = parseOmadaPortalQuery(row, nowMs);
  // A controller redirect is one complete, short-lived statement. A bad timestamp, IP,
  // radio or site must not quietly degrade into a raw MAC-only lookup. The MAC-only
  // lookup remains available to trusted server workflows that pass just clientMac.
  const redirectDetails = ["clientIp", "apMac", "ssidName", "radioId", "site", "t"];
  if (redirectDetails.some((key) => key in row) && parsed === null) return null;
  const normalizeMac = (value: unknown) => {
    const address = text(value)?.replaceAll("-", ":").toUpperCase() ?? null;
    return address !== null && MAC_ADDRESS.test(address) ? address : null;
  };
  const clientMac = parsed?.clientMac ?? normalizeMac(row.clientMac);
  const apMac = parsed?.apMac ?? normalizeMac(row.apMac);
  const site = parsed?.siteId ?? text(row.site);
  const ssid = parsed?.ssidName ?? text(row.ssidName);
  const peer = requestIp?.trim().replace(/^::ffff:/i, "") ?? null;
  if (clientMac === null && (peer === null || isIP(peer) === 0)) return null;
  if (row.clientMac !== null && "clientMac" in row && clientMac === null) return null;
  if (row.apMac !== null && "apMac" in row && apMac === null) return null;
  const matches: OmadaPortalContext[] = [];
  const selected = accessPoints.filter(
    (ap) =>
      (site === null || site === ap.siteId) &&
      (apMac === null || apMac === normalizeMac(ap.apMac)) &&
      (ssid === null || ssid === ap.ssidName),
  );
  for (const siteId of new Set(selected.map((ap) => ap.siteId))) {
    const connected = await clients(siteId);
    for (const client of connected) {
      if (client.active !== true) continue;
      const address = normalizeMac(client.mac),
        ip = text(client.ip),
        accessMac = normalizeMac(client.apMac);
      if (
        address === null ||
        ip === null ||
        accessMac === null ||
        (parsed !== null &&
          (ip !== parsed.clientIp || integer(client.radioId) !== parsed.radioId)) ||
        (clientMac !== null ? address !== clientMac : ip !== peer)
      )
        continue;
      const ap =
        selected.find(
          (v) =>
            v.siteId === siteId &&
            normalizeMac(v.apMac) === accessMac &&
            v.ssidName === client.ssid,
        ) ?? null;
      if (ap === null) continue;
      const context = validatedContext(
        {
          clientMac: address,
          clientIp: ip,
          apMac: accessMac,
          ssidName: ap.ssidName,
          radioId: client.radioId,
          siteId,
          timestampMs: nowMs,
        },
        nowMs,
      );
      if (context !== null) matches.push(context);
    }
  }
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

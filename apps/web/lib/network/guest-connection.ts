import { createHmac } from "node:crypto";
import { openCredential, sealCredential } from "../credentials.ts";
import { type OmadaPortalContext, parseOmadaPortalContext } from "./omada-portal-context.ts";

export type GuestConnection = { ticket: string; storageKey: string };

/** Recovered device identifiers stay server-side; this ticket cannot establish an entitlement. */
export function issueGuestConnection(
  portalId: string,
  context: OmadaPortalContext,
): GuestConnection {
  const ticket = sealCredential(JSON.stringify({ purpose: "guest-connection", portalId, context }));
  const storageKey = createHmac("sha256", process.env.ENCRYPTION_KEY ?? "")
    .update(`guest-connection:${portalId}:${context.apMac}:${context.clientMac}`)
    .digest("hex");
  return { ticket, storageKey };
}

export function readGuestConnection(ticket: string | null, portalId: string, nowMs = Date.now()) {
  if (ticket === null || ticket.length > 4096) return null;
  try {
    const value: unknown = JSON.parse(openCredential(ticket));
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const row = value as Record<string, unknown>;
    if (row.purpose !== "guest-connection" || row.portalId !== portalId) return null;
    return parseOmadaPortalContext(row.context, nowMs);
  } catch {
    return null;
  }
}

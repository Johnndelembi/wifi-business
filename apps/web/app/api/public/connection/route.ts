import { headers } from "next/headers";
import { issueGuestConnection } from "@/lib/network/guest-connection";
import { OmadaApi } from "@/lib/network/omada-api";
import {
  parseOmadaPortalQuery,
  resolveControllerPortalContext,
} from "@/lib/network/omada-portal-context";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const PORTAL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HINTS = ["clientMac", "clientIp", "apMac", "ssidName", "radioId", "site", "t"] as const;
const noStore = { "Cache-Control": "private, no-store", "Retry-After": "2" };

/** A recent Omada redirect is a hint. Only a matching live controller client earns a ticket. */
export async function GET(request: Request) {
  if (request.url.length > 8192)
    return Response.json({ connection: null }, { status: 400, headers: noStore });
  const parameters = new URL(request.url).searchParams;
  const portalId = parameters.get("portalId");
  if (portalId === null || !PORTAL_ID.test(portalId) || parameters.getAll("portalId").length !== 1)
    return Response.json({ connection: null }, { status: 400, headers: noStore });
  const query: Record<string, string> = {};
  for (const key of HINTS) {
    const values = parameters.getAll(key);
    if (values.length > 1)
      return Response.json({ connection: null }, { status: 400, headers: noStore });
    if (values[0] !== undefined) query[key] = values[0];
  }
  const onVercel = process.env.VERCEL === "1" || process.env.VERCEL_ENV !== undefined;
  const redirect = onVercel ? parseOmadaPortalQuery(query) : null;
  if (onVercel && redirect === null)
    return Response.json({ connection: null }, { status: 400, headers: noStore });
  try {
    const admin = createAdminClient();
    const { data: account, error: accountError } = await admin
      .from("accounts")
      .select("id,status")
      .eq("public_portal_id", portalId)
      .maybeSingle();
    if (accountError) throw accountError;
    if (account?.status !== "active")
      return Response.json({ connection: null }, { status: 404, headers: noStore });

    const { data: settings, error: settingsError } = await admin
      .from("portal_settings")
      .select("published")
      .eq("account_id", account.id)
      .maybeSingle();
    if (settingsError) throw settingsError;
    if (settings?.published !== true)
      return Response.json({ connection: null }, { status: 404, headers: noStore });

    let accessPoints = admin
      .from("access_points")
      .select("controller_site_id,controller_mac,ssid_name")
      .is("removed_at", null)
      .eq("account_id", account.id)
      .eq("status", "connected")
      .not("portal_applied_at", "is", null);
    if (redirect !== null)
      accessPoints = accessPoints
        .eq("controller_site_id", redirect.siteId)
        .eq("controller_mac", redirect.apMac)
        .eq("ssid_name", redirect.ssidName);
    const { data: aps, error: apsError } = await accessPoints.limit(onVercel ? 2 : 100);
    if (apsError) throw apsError;
    if (onVercel && aps?.length !== 1)
      return Response.json({ connection: null }, { headers: noStore });
    const verified = (aps ?? []).flatMap((ap) =>
      ap.controller_site_id !== null && ap.controller_mac !== null
        ? [{ siteId: ap.controller_site_id, apMac: ap.controller_mac, ssidName: ap.ssid_name }]
        : [],
    );
    const requestHeaders = await headers();
    const forwarded = requestHeaders.get("x-forwarded-for");
    const peer = onVercel ? null : (forwarded?.split(",")[0]?.trim() ?? null);
    const api = new OmadaApi();
    const context = await resolveControllerPortalContext(query, peer, verified, (siteId) =>
      api.clients(siteId),
    );
    return Response.json(
      { connection: context === null ? null : issueGuestConnection(portalId, context) },
      { headers: noStore },
    );
  } catch {
    return Response.json({ connection: null }, { status: 503, headers: noStore });
  }
}

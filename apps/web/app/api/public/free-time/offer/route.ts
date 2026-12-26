import { record, stringValue } from "@/lib/account/owner";
import { readGuestConnection } from "@/lib/network/guest-connection";
import { DEFAULT_FREE_TIME_OFFER_COPY, parseFreeTimeOfferCopy } from "@/lib/portal-free-time";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 4096)
    return Response.json({ eligible: false }, { status: 413, headers: PRIVATE });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 4096)
    return Response.json({ eligible: false }, { status: 413, headers: PRIVATE });
  let body: Record<string, unknown> | null = null;
  try {
    body = record(JSON.parse(raw) as unknown);
  } catch {
    body = null;
  }
  const portalId = stringValue(body?.portalId);
  if (portalId === null || !UUID.test(portalId))
    return Response.json({ eligible: false }, { status: 400, headers: PRIVATE });
  const context = readGuestConnection(stringValue(body?.connectionTicket), portalId);
  if (context === null)
    return Response.json({ eligible: false }, { status: 400, headers: PRIVATE });
  try {
    const admin = createAdminClient();
    const { data: account } = await admin
      .from("accounts")
      .select("id")
      .eq("public_portal_id", portalId)
      .eq("status", "active")
      .maybeSingle();
    if (account === null)
      return Response.json({ eligible: false }, { status: 404, headers: PRIVATE });
    const { data: minutes, error } = await admin.rpc("available_free_time", {
      target_account_id: account.id,
      target_site_id: context.siteId,
      target_client_mac: context.clientMac,
      target_ap_mac: context.apMac,
      target_ssid_name: context.ssidName,
    });
    if (error) return Response.json({ eligible: false }, { status: 503, headers: PRIVATE });
    let offerCopy = DEFAULT_FREE_TIME_OFFER_COPY;
    if (typeof minutes === "number") {
      const { data: settings, error: settingsError } = await admin
        .from("free_time_settings")
        .select(
          "offer_eyebrow,offer_title,offer_description,claim_button_label,dismiss_button_label",
        )
        .eq("account_id", account.id)
        .single();
      if (settingsError || settings === null)
        return Response.json({ eligible: false }, { status: 503, headers: PRIVATE });
      offerCopy =
        parseFreeTimeOfferCopy({
          eyebrow: settings.offer_eyebrow,
          title: settings.offer_title,
          description: settings.offer_description,
          claimLabel: settings.claim_button_label,
          dismissLabel: settings.dismiss_button_label,
        }) ?? DEFAULT_FREE_TIME_OFFER_COPY;
    }
    return Response.json(
      { eligible: typeof minutes === "number", durationMinutes: minutes, offerCopy },
      { headers: PRIVATE },
    );
  } catch {
    return Response.json({ eligible: false }, { status: 503, headers: PRIVATE });
  }
}

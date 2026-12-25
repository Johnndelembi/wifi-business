import { after } from "next/server";
import { getOwnerContext } from "@/lib/account/owner";
import { authorizeGuestSession } from "@/lib/network/authorize-guest";
import { OmadaApi } from "@/lib/network/omada-api";
import { resolveControllerPortalContext } from "@/lib/network/omada-portal-context";
export const maxDuration = 120;
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ bindingId: string }> },
) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { bindingId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bindingId))
    return Response.json({ error: "Invalid binding." }, { status: 400 });
  const { data: binding } = await owner.supabase
    .from("device_bindings")
    .select("*")
    .eq("id", bindingId)
    .eq("account_id", owner.accountId)
    .maybeSingle();
  if (binding === null)
    return Response.json({ error: "Device binding not found." }, { status: 404 });
  const { data: ap } = await owner.supabase
    .from("access_points")
    .select("controller_site_id,controller_mac,ssid_name")
    .is("removed_at", null)
    .eq("id", binding.access_point_id)
    .eq("account_id", owner.accountId)
    .eq("status", "connected")
    .not("portal_applied_at", "is", null)
    .maybeSingle();
  if (ap === null || ap.controller_site_id === null || ap.controller_mac === null)
    return Response.json({ error: "The access point is not ready." }, { status: 409 });
  try {
    const api = new OmadaApi();
    const live = await resolveControllerPortalContext(
      { clientMac: binding.device_mac },
      null,
      [{ siteId: ap.controller_site_id, apMac: ap.controller_mac, ssidName: ap.ssid_name }],
      (site) => api.clients(site),
    );
    if (live === null || live.clientIp !== binding.device_ip)
      return Response.json(
        {
          error:
            "Connect this exact device to the selected WiFi. Its MAC and IP must match the binding.",
        },
        { status: 409 },
      );
    const { data: sessionId, error } = await owner.supabase.rpc("activate_device_binding", {
      target_binding_id: binding.id,
      target_radio_id: live.radioId,
    });
    if (error || sessionId === null)
      return Response.json({ error: "Could not authorize this binding." }, { status: 409 });
    after(async () => {
      await authorizeGuestSession(sessionId);
    });
    return Response.json(
      { status: "access_pending" },
      { status: 202, headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json(
      { error: "The controller could not verify this device. Try again shortly." },
      { status: 503 },
    );
  }
}

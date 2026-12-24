import { createAdminClient } from "@/lib/supabase/admin";
import { OmadaApi } from "./omada-api";

/** Cancel only the scoped entitlement selected by a database lease; never a newer valid grant. */
export async function revokeGuestSession(sessionId: string) {
  const admin = createAdminClient();
  const leaseStarted = performance.now();
  const { data: lease, error } = await admin.rpc("claim_guest_controller_operation", {
    target_device_session_id: sessionId,
    target_kind: "revoke",
  });
  if (error || lease === null) return false;
  try {
    const { data: session } = await admin
      .from("guest_device_sessions")
      .select("account_id,device_reference,omada_site_id,access_point_reference,omada_ssid_name")
      .eq("id", sessionId)
      .maybeSingle();
    if (
      session?.device_reference === null ||
      session?.omada_site_id === null ||
      session?.access_point_reference === null ||
      session?.omada_ssid_name === null ||
      session === null
    )
      throw new Error("Missing device connection.");
    const api = new OmadaApi();
    const { data: ap } = await admin
      .from("access_points")
      .select("serial_number,controller_mac")
      .eq("account_id", session.account_id)
      .eq("controller_site_id", session.omada_site_id)
      .eq("controller_mac", session.access_point_reference)
      .eq("ssid_name", session.omada_ssid_name)
      .maybeSingle();
    if (ap === null || ap.controller_mac === null) throw new Error("Missing access point binding.");
    const device = await api.ownedDevice(
      session.omada_site_id,
      ap.serial_number,
      ap.controller_mac,
    );
    if (device?.status !== 1)
      throw new Error(
        "Access point is disconnected. Restore its controller connection to verify cutoff.",
      );
    const verify = () =>
      api.guestAccessRevoked(
        session.omada_site_id as string,
        session.device_reference as string,
        session.access_point_reference as string,
        session.omada_ssid_name as string,
      );
    if (!(await verify())) {
      if (performance.now() - leaseStarted > 60_000)
        throw new Error("Controller lease window has ended.");
      await api.unauthorizeGuest(session.omada_site_id, session.device_reference);
      if (!(await verify())) throw new Error("Controller still reports valid access.");
    }
    const { data: confirmed, error: confirmError } = await admin.rpc("confirm_guest_revocation", {
      target_device_session_id: sessionId,
      target_lease_id: lease,
    });
    return confirmError === null && confirmed === true;
  } catch (error) {
    await admin
      .from("device_access_authorizations")
      .update({
        revocation_error:
          error instanceof Error &&
          error.message ===
            "Access point is disconnected. Restore its controller connection to verify cutoff."
            ? error.message
            : "Live cutoff is unverified. Reconnect the device to this WiFi; HashiNet will retry.",
      })
      .eq("device_session_id", sessionId)
      .is("controller_cutoff_confirmed_at", null);
    return false;
  } finally {
    await admin.rpc("release_guest_controller_operation", {
      target_device_session_id: sessionId,
      target_lease_id: lease,
    });
  }
}

export async function resumeGuestRevocations() {
  const admin = createAdminClient(),
    now = new Date().toISOString();
  const { data } = await admin
    .from("device_access_authorizations")
    .select("device_session_id")
    .is("controller_cutoff_confirmed_at", null)
    .or(
      `and(or(revocation_requested_at.not.is.null,and(access_expires_at.lte.${now},controller_attempted_at.not.is.null)),or(revocation_attempted_at.is.null,revocation_attempted_at.lt.${new Date(Date.now() - 30_000).toISOString()}))`,
    )
    .order("revocation_attempted_at", { ascending: true, nullsFirst: true })
    .order("access_expires_at", { ascending: true, nullsFirst: false })
    .limit(3);
  for (const grant of data ?? []) await revokeGuestSession(grant.device_session_id);
}

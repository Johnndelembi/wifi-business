import { openCredential } from "@/lib/credentials";
import { OmadaExternalPortalClient } from "@/lib/network/omada-external-portal";
import type { OmadaPortalContext } from "@/lib/network/omada-portal-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { OmadaApi } from "./omada-api";
import { resolveControllerPortalContext } from "./omada-portal-context";

function storedContext(value: {
  device_reference: string | null;
  access_point_reference: string | null;
  omada_client_ip: string | null;
  omada_ssid_name: string | null;
  omada_radio_id: number | null;
  omada_site_id: string | null;
  omada_timestamp_ms: number | null;
}): OmadaPortalContext | null {
  if (
    value.device_reference === null ||
    value.access_point_reference === null ||
    value.omada_client_ip === null ||
    value.omada_ssid_name === null ||
    (value.omada_radio_id !== 0 && value.omada_radio_id !== 1) ||
    value.omada_site_id === null ||
    value.omada_timestamp_ms === null
  )
    return null;
  return {
    clientMac: value.device_reference,
    clientIp: value.omada_client_ip,
    apMac: value.access_point_reference,
    ssidName: value.omada_ssid_name,
    radioId: value.omada_radio_id,
    siteId: value.omada_site_id,
    timestampMs: value.omada_timestamp_ms,
  };
}

/** A persisted entitlement permits the attempt; only controller confirmation marks it online. */
export async function authorizeGuestSession(deviceSessionId: string) {
  let admin: ReturnType<typeof createAdminClient>, controller: OmadaExternalPortalClient;
  try {
    admin = createAdminClient();
  } catch {
    return false;
  }
  const { data: authorization } = await admin
    .from("device_access_authorizations")
    .select(
      "id, account_id, status, payment_id, voucher_id, binding_id, free_time_claim_id, revocation_requested_at",
    )
    .eq("device_session_id", deviceSessionId)
    .maybeSingle();
  if (
    authorization === null ||
    authorization.status !== "pending_controller" ||
    authorization.revocation_requested_at !== null
  )
    return false;
  const { data: site } = await admin
    .from("account_network_sites")
    .select("hotspot_operator_name,hotspot_password_ciphertext")
    .eq("account_id", authorization.account_id)
    .maybeSingle();
  if (
    site === null ||
    site.hotspot_operator_name === null ||
    site.hotspot_password_ciphertext === null
  )
    return false;
  try {
    controller = new OmadaExternalPortalClient({
      name: site.hotspot_operator_name,
      password: openCredential(site.hotspot_password_ciphertext),
    });
  } catch {
    return false;
  }

  const { data: session } = await admin
    .from("guest_device_sessions")
    .select(
      "device_reference, access_point_reference, omada_client_ip, omada_ssid_name, omada_radio_id, omada_site_id, omada_timestamp_ms",
    )
    .eq("id", deviceSessionId)
    .eq("account_id", authorization.account_id)
    .maybeSingle();
  if (session === null) return false;
  const context = storedContext(session);
  if (context === null) return false;
  const { data: ap } = await admin
    .from("access_points")
    .select("id")
    .is("removed_at", null)
    .eq("account_id", authorization.account_id)
    .eq("controller_site_id", context.siteId)
    .eq("controller_mac", context.apMac)
    .eq("ssid_name", context.ssidName)
    .eq("status", "connected")
    .not("portal_applied_at", "is", null)
    .maybeSingle();
  if (ap === null) return false;
  const entitlement =
    authorization.voucher_id !== null
      ? await admin
          .from("vouchers")
          .select("speed_limit_mbps_snapshot, data_limit_mb_snapshot")
          .eq("id", authorization.voucher_id)
          .eq("account_id", authorization.account_id)
          .eq("status", "redeeming")
          .maybeSingle()
      : authorization.binding_id !== null
        ? await admin
            .from("device_bindings")
            .select("speed_limit_mbps_snapshot, data_limit_mb_snapshot")
            .eq("id", authorization.binding_id)
            .eq("account_id", authorization.account_id)
            .eq("device_session_id", deviceSessionId)
            .not("approved_at", "is", null)
            .maybeSingle()
        : authorization.free_time_claim_id !== null
          ? await admin
              .from("free_time_claims")
              .select("speed_limit_mbps_snapshot, data_limit_mb_snapshot")
              .eq("id", authorization.free_time_claim_id)
              .eq("account_id", authorization.account_id)
              .eq("device_session_id", deviceSessionId)
              .maybeSingle()
          : await admin
              .from("payments")
              .select("speed_limit_mbps_snapshot, data_limit_mb_snapshot")
              .eq("id", authorization.payment_id ?? "")
              .eq("account_id", authorization.account_id)
              .eq("status", "succeeded")
              .maybeSingle();
  if (entitlement.data === null) return false;
  if (authorization.binding_id !== null || authorization.free_time_claim_id !== null) {
    try {
      const api = new OmadaApi();
      const live = await resolveControllerPortalContext(
        { clientMac: context.clientMac },
        null,
        [{ siteId: context.siteId, apMac: context.apMac, ssidName: context.ssidName }],
        (site) => api.clients(site),
      );
      if (
        live === null ||
        (authorization.binding_id !== null && live.clientIp !== context.clientIp)
      )
        return false;
      if (authorization.free_time_claim_id !== null) {
        const { error: updateError } = await admin
          .from("guest_device_sessions")
          .update({
            omada_client_ip: live.clientIp,
            omada_radio_id: live.radioId,
            omada_timestamp_ms: live.timestampMs,
          })
          .eq("id", deviceSessionId)
          .eq("account_id", authorization.account_id);
        if (updateError) return false;
        context.clientIp = live.clientIp;
      }
      context.radioId = live.radioId;
      context.timestampMs = live.timestampMs;
    } catch {
      return false;
    }
  }
  const leaseStarted = performance.now();
  const { data: lease, error: leaseError } = await admin.rpc("claim_guest_controller_operation", {
    target_device_session_id: deviceSessionId,
    target_kind: "authorize",
  });
  if (leaseError || lease === null) return false;
  try {
    const { data: claimed, error } = await admin.rpc("claim_device_access_attempt", {
      target_authorization_id: authorization.id,
    });
    if (error || claimed !== true) return false;
    const { data: deadline } = await admin
      .from("device_access_authorizations")
      .select("access_expires_at")
      .eq("id", authorization.id)
      .maybeSingle();
    if (deadline?.access_expires_at === null || deadline === null) return false;
    // Keep both controller requests inside the two-minute lease, even after a slow database read.
    if (performance.now() - leaseStarted > 60_000) return false;
    try {
      const reference = await controller.authorize(context, {
        expiresAt: new Date(deadline.access_expires_at),
        speedLimitMbps: entitlement.data.speed_limit_mbps_snapshot,
        dataLimitMb: entitlement.data.data_limit_mb_snapshot,
      });
      const { data: confirmed, error: confirmError } = await admin.rpc("confirm_device_access", {
        target_authorization_id: authorization.id,
        target_controller_reference: reference,
      });
      return confirmError === null && confirmed === true;
    } catch {
      return false;
    }
  } finally {
    await admin.rpc("release_guest_controller_operation", {
      target_device_session_id: deviceSessionId,
      target_lease_id: lease,
    });
  }
}

export async function resumeGuestAuthorizations() {
  const admin = createAdminClient(),
    now = new Date().toISOString();
  const { data } = await admin
    .from("device_access_authorizations")
    .select("device_session_id")
    .eq("status", "pending_controller")
    .or(`access_expires_at.is.null,access_expires_at.gt.${now}`)
    .order("created_at")
    .limit(3);
  for (const authorization of data ?? [])
    await authorizeGuestSession(authorization.device_session_id);
}

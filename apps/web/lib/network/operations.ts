import { randomBytes } from "node:crypto";
import { openCredential, sealCredential } from "@/lib/credentials";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientObservations } from "./client-observations";
import {
  checkDeviceSerial,
  directAdoption,
  OmadaAdopting,
  OmadaSetupNeeded,
  pendingConfirmedDevice,
} from "./direct-adoption";
import { OmadaApi, OmadaError, OmadaWaiting } from "./omada-api";
import { controllerDeviceHost, guestPortalUrl } from "./portal-address.mjs";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
function string(value: unknown) {
  return typeof value === "string" ? value : null;
}
function normalizedMac(value: unknown) {
  return typeof value === "string" ? value.toUpperCase().replaceAll("-", ":") : null;
}

async function controllerSite(accountId: string, api: OmadaApi) {
  const deviceHost = controllerDeviceHost();
  if (deviceHost === null)
    throw new OmadaError(null, "The controller's device management address is not configured.");
  await api.ensureDeviceManagementHost(deviceHost);
  const admin = createAdminClient();
  const { error: insertError } = await admin.from("account_network_sites").upsert(
    {
      account_id: accountId,
      device_username: "hashinet",
      device_password_ciphertext: sealCredential(`Hn!${randomBytes(24).toString("base64url")}9a`),
      hotspot_operator_name: `hn-${accountId.replaceAll("-", "")}`,
      hotspot_password_ciphertext: sealCredential(randomBytes(32).toString("base64url")),
    },
    { onConflict: "account_id", ignoreDuplicates: true },
  );
  if (insertError) throw new Error("Site storage unavailable.");
  const { data: site } = await admin
    .from("account_network_sites")
    .select("*")
    .eq("account_id", accountId)
    .single();
  if (
    site === null ||
    site.device_username === null ||
    site.device_password_ciphertext === null ||
    site.hotspot_operator_name === null ||
    site.hotspot_password_ciphertext === null
  )
    throw new Error("Site credentials unavailable.");
  const siteId =
    site.controller_site_id ??
    (await api.ensureSite(
      accountId,
      site.device_username,
      openCredential(site.device_password_ciphertext),
    ));
  const operatorId = await api.ensureOperator(
    siteId,
    site.hotspot_operator_name,
    openCredential(site.hotspot_password_ciphertext),
  );
  const { error } = await admin
    .from("account_network_sites")
    .update({
      controller_site_id: siteId,
      hotspot_operator_id: operatorId,
      status: "ready",
      updated_at: new Date().toISOString(),
    })
    .eq("account_id", accountId);
  if (error) throw new Error("Site confirmation unavailable.");
  return siteId;
}

export async function runNetworkOperation(operationId: string) {
  const admin = createAdminClient();
  const { data: claimed, error: claimError } = await admin.rpc("claim_network_operation", {
    target_operation_id: operationId,
  });
  const job = record(claimed);
  if (claimError || job === null) return;
  const accountId = string(job.account_id),
    apId = string(job.access_point_id),
    leaseId = string(job.lease_id),
    kind = string(job.kind);
  if (accountId === null || apId === null || leaseId === null || kind === null) return;
  const finish = async (status: "succeeded" | "waiting" | "failed", message: string | null) => {
    await admin
      .from("network_operations")
      .update({
        status,
        message,
        lease_until: null,
        next_attempt_at: new Date(Date.now() + 30_000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", operationId)
      .eq("lease_id", leaseId);
  };
  try {
    const api = new OmadaApi();
    const { data: ap } = await admin
      .from("access_points")
      .select("*")
      .eq("id", apId)
      .eq("account_id", accountId)
      .single();
    const { data: account } = await admin
      .from("accounts")
      .select("public_portal_id,status")
      .eq("id", accountId)
      .single();
    if (ap === null || account === null || account.status !== "active")
      throw new OmadaError(null, "The access point account is not active.");
    if (ap.removed_at !== null && kind !== "refresh_clients")
      throw new OmadaError(null, "This access point was removed from the account.");
    // Observations retain historical mappings for cutoff without reprovisioning a removed AP.
    const siteId =
      kind === "refresh_clients" ? ap.controller_site_id : await controllerSite(accountId, api);
    if (siteId === null)
      throw new OmadaError(null, "This access point has no verified controller site.");
    if (ap.controller_mac !== null && ap.controller_site_id !== siteId)
      throw new OmadaError(null, "The AP's confirmed account site does not match the controller.");
    const readopting = ap.readoption_requested_at !== null;
    if (readopting && kind !== "onboard")
      throw new OmadaAdopting(
        "The owner-confirmed AP reconnect must complete before other network operations.",
      );
    const advanceReadoption = async (step: "started" | "confirmed") => {
      if (ap.readoption_requested_at === null) return;
      const { data, error } = await admin.rpc("advance_access_point_readoption", {
        target_access_point_id: apId,
        target_account_id: accountId,
        target_requested_at: ap.readoption_requested_at,
        target_operation_id: operationId,
        target_lease_id: leaseId,
        target_step: step,
      });
      if (error || data !== true)
        throw new OmadaWaiting(
          "The AP reconnect is waiting for its current operation to finish. Checking again shortly.",
        );
    };
    const device =
      (ap.controller_mac === null || readopting) && kind === "onboard"
        ? await directAdoption(
            api,
            siteId,
            {
              serialNumber: ap.serial_number,
              registeredMac: readopting ? ap.controller_mac : ap.registered_mac,
              informConfirmed: ap.inform_confirmed_at !== null,
              startedAt: ap.adoption_started_at,
              username:
                ap.adoption_username_ciphertext === null
                  ? null
                  : openCredential(ap.adoption_username_ciphertext),
              password:
                ap.adoption_password_ciphertext === null
                  ? null
                  : openCredential(ap.adoption_password_ciphertext),
              retryFailed: !readopting && job.attempts === 1,
              requireSiteMatch: readopting,
            },
            async (address) => {
              if (readopting) {
                await advanceReadoption("started");
                return;
              }
              const { error } = await admin
                .from("access_points")
                .update({
                  controller_site_id: siteId,
                  registered_mac: address,
                  setup_state: "adopting",
                  adoption_started_at: new Date().toISOString(),
                  provisioning_error: null,
                })
                .eq("id", apId)
                .eq("account_id", accountId);
              if (error) throw new Error("Adoption attempt storage unavailable.");
            },
          )
        : await api.ownedDevice(siteId, ap.serial_number, ap.controller_mac);
    if (!device) {
      if (
        ap.removed_at === null &&
        ap.controller_mac !== null &&
        pendingConfirmedDevice(
          await api.devices(siteId),
          siteId,
          ap.serial_number,
          ap.controller_mac,
        ) !== null
      )
        throw new OmadaSetupNeeded(
          "needs_credentials",
          "The controller can reach this AP, but it is Pending adoption again. Confirm its Inform address and enter its current AP admin login to reconnect it.",
        );
      throw new OmadaWaiting(
        "Waiting for this account's adopted AP to contact the controller. Complete its Controller Inform setup if it has not been connected yet.",
      );
    }
    const deviceMac = normalizedMac(device.mac),
      model = string(device.modelName) ?? string(device.model);
    if (deviceMac === null || !/^([A-F0-9]{2}:){5}[A-F0-9]{2}$/.test(deviceMac) || model === null)
      throw new OmadaError(null, "The controller has not confirmed the AP identity.");
    const connected = device.status === 1;
    if (readopting) await advanceReadoption("confirmed");
    const { error: identityError } = await admin
      .from("access_points")
      .update({
        controller_site_id: siteId,
        controller_device_id: deviceMac,
        controller_mac: deviceMac,
        model,
        hardware_version: string(device.modelVersion),
        firmware_version: string(device.firmwareVersion),
        adoption_confirmed_at: ap.adoption_confirmed_at ?? new Date().toISOString(),
        setup_state: "adopted",
        serial_verified_at: checkDeviceSerial(device, ap.serial_number)
          ? new Date().toISOString()
          : ap.serial_verified_at,
        adoption_username_ciphertext: null,
        adoption_password_ciphertext: null,
        status: connected ? "connected" : device.status === 2 ? "registered" : "offline",
        last_seen_at:
          typeof device.lastSeen === "number"
            ? new Date(device.lastSeen).toISOString()
            : connected
              ? new Date().toISOString()
              : ap.last_seen_at,
        provisioning_error: null,
      })
      .eq("id", apId)
      .eq("account_id", accountId);
    if (identityError) throw new Error("Device identity could not be saved.");
    if (kind === "firmware_check" || kind === "firmware_upgrade") {
      if (!connected)
        throw new OmadaWaiting("Connect the AP before checking or installing firmware.");
      const firmware = await api.firmware(siteId, deviceMac);
      if (firmware.current === null)
        throw new OmadaError(null, "The controller did not report installed firmware.");
      await admin
        .from("access_points")
        .update({
          firmware_version: firmware.current,
          latest_firmware_version: firmware.latest,
          firmware_release_notes: firmware.notes,
          firmware_checked_at: new Date().toISOString(),
          ...(ap.firmware_upgrade_target === firmware.current
            ? { firmware_upgrade_target: null }
            : {}),
        })
        .eq("id", apId)
        .eq("account_id", accountId);
      if (kind === "firmware_upgrade") {
        const payload = record(job.payload),
          target = string(payload?.targetVersion);
        if (payload?.confirmed === true && target !== null && firmware.current === target) {
          await admin
            .from("access_points")
            .update({ firmware_upgrade_target: null })
            .eq("id", apId)
            .eq("account_id", accountId);
          await finish("succeeded", null);
          return;
        }
        if (payload?.confirmed !== true || target === null || firmware.latest !== target)
          throw new OmadaError(
            null,
            "The requested firmware is no longer a compatible available update. Check again first.",
          );
        if (ap.firmware_upgrade_target !== target) {
          await api.upgrade(siteId, deviceMac);
          await admin
            .from("access_points")
            .update({
              firmware_upgrade_target: target,
              firmware_upgrade_requested_at: new Date().toISOString(),
            })
            .eq("id", apId)
            .eq("account_id", accountId);
        }
        throw new OmadaWaiting(
          "The controller accepted the firmware update. Waiting for the AP to reconnect with the requested version.",
        );
      }
      await finish("succeeded", null);
      return;
    }
    if (!connected && kind !== "refresh_clients")
      await admin
        .from("guest_device_sessions")
        .update({
          controller_online: false,
          controller_rssi_dbm: null,
          controller_seen_at: new Date().toISOString(),
        })
        .eq("account_id", accountId)
        .eq("access_point_reference", deviceMac)
        .eq("omada_site_id", siteId);
    if (kind === "refresh_clients") {
      const clients = connected ? await api.clients(siteId) : [],
        seenAt = new Date().toISOString();
      const observations = clientObservations(clients, deviceMac, ap.ssid_name);
      const { error: observationError } = await admin.rpc("record_controller_clients", {
        target_access_point_id: apId,
        target_observed_at: seenAt,
        target_clients: observations,
      });
      if (observationError)
        throw new OmadaError(null, "The client observations could not be saved.");
      if (connected) {
        const { error: trafficError } = await admin.rpc("record_guest_traffic", {
          target_access_point_id: apId,
          target_observed_at: seenAt,
          target_clients: observations,
        });
        if (trafficError)
          throw new OmadaError(null, "The client traffic observations could not be saved.");
      }
      if (!connected) throw new OmadaWaiting("The controller reports this AP offline.");
      await finish("succeeded", null);
      return;
    }
    if (!connected)
      throw new OmadaWaiting(
        "Waiting for the adopted AP to connect before configuring guest WiFi.",
      );
    const desiredPortalUrl = guestPortalUrl(account.public_portal_id);
    if (
      ap.portal_applied_at !== null &&
      ap.portal_applied_url === desiredPortalUrl &&
      ap.controller_wlan_id !== null &&
      ap.controller_ssid_id !== null &&
      ap.controller_portal_id !== null
    ) {
      await finish("succeeded", null);
      return;
    }
    if (!/^EAP110(?:-Outdoor)?$/i.test(model))
      throw new OmadaError(
        null,
        "Automatic guest setup currently supports the validated EAP110 family only.",
      );
    const { data: portal } = await admin
      .from("portal_settings")
      .select("published")
      .eq("account_id", accountId)
      .single();
    if (portal?.published !== true)
      throw new OmadaWaiting("Publish this account's captive portal before enabling guest WiFi.");
    const invalidated = await admin
      .from("access_points")
      .update({ portal_applied_at: null })
      .eq("id", apId)
      .eq("account_id", accountId);
    if (invalidated.error) throw new Error("Portal policy confirmation could not be invalidated.");
    const wifi = await api.configureGuestWifi(
      siteId,
      deviceMac,
      apId,
      ap.ssid_name,
      desiredPortalUrl,
    );
    const current = await api.ownedDevice(siteId, ap.serial_number, deviceMac);
    const { error: policyError } = await admin
      .from("access_points")
      .update({
        controller_wlan_id: wifi.wlanId,
        controller_ssid_id: wifi.ssidId,
        controller_portal_id: wifi.portalId,
        portal_applied_at: current?.status === 1 ? new Date().toISOString() : null,
        portal_applied_url: current?.status === 1 ? desiredPortalUrl : null,
        provisioning_error: null,
      })
      .eq("id", apId)
      .eq("account_id", accountId);
    if (policyError) throw new Error("Confirmed portal configuration could not be saved.");
    if (current?.status !== 1)
      throw new OmadaWaiting(
        "The controller is applying guest WiFi. Waiting for the AP to reconnect.",
      );
    await finish("succeeded", null);
  } catch (error) {
    const waiting = error instanceof OmadaWaiting;
    const message =
      error instanceof OmadaError || waiting
        ? error.message
        : "The network operation could not complete. Retry after checking the controller connection.";
    if (waiting) {
      const reconnect = error instanceof OmadaSetupNeeded || error instanceof OmadaAdopting;
      const update = admin
        .from("access_points")
        .update({
          provisioning_error: null,
          status: "registered",
          ...(reconnect ? { portal_applied_at: null, portal_applied_url: null } : {}),
          setup_state:
            error instanceof OmadaSetupNeeded
              ? error.stage
              : error instanceof OmadaAdopting
                ? "adopting"
                : "searching",
        })
        .eq("id", apId)
        .eq("account_id", accountId);
      if (reconnect) await update;
      else await update.is("controller_mac", null);
    }
    if (!waiting)
      await admin
        .from("access_points")
        .update({ provisioning_error: message, status: "needs_attention", setup_state: "failed" })
        .eq("id", apId)
        .eq("account_id", accountId);
    await finish(waiting ? "waiting" : "failed", message);
  }
}

export async function resumeNetworkOperations(accountId: string | null = null) {
  const admin = createAdminClient();
  let query = admin
    .from("network_operations")
    .select("id")
    .in("status", ["queued", "waiting", "running"])
    .or(`lease_until.is.null,lease_until.lt.${new Date().toISOString()}`)
    .lte("next_attempt_at", new Date().toISOString())
    .order("created_at")
    .limit(3);
  if (accountId !== null) query = query.eq("account_id", accountId);
  const { data } = await query;
  for (const job of data ?? []) await runNetworkOperation(job.id);
}

/** Address changes reconcile only already-adopted APs; this never starts adoption. */
export async function queuePortalReconciliations() {
  const admin = createAdminClient();
  const { data: aps } = await admin
    .from("access_points")
    .select("id,account_id,portal_applied_at,portal_applied_url")
    .is("removed_at", null)
    .not("controller_mac", "is", null)
    .limit(100);
  for (const ap of aps ?? []) {
    const { data: account } = await admin
      .from("accounts")
      .select("public_portal_id,status")
      .eq("id", ap.account_id)
      .maybeSingle();
    if (
      account?.status !== "active" ||
      (ap.portal_applied_at !== null &&
        ap.portal_applied_url === guestPortalUrl(account.public_portal_id))
    )
      continue;
    const { data: portal } = await admin
      .from("portal_settings")
      .select("published")
      .eq("account_id", ap.account_id)
      .maybeSingle();
    if (portal?.published !== true) continue;
    const { data: latest, error } = await admin
      .from("network_operations")
      .select("status,updated_at")
      .eq("access_point_id", ap.id)
      .eq("kind", "sync")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (
      error ||
      (latest !== null &&
        (["queued", "running", "waiting"].includes(latest.status) ||
          Date.parse(latest.updated_at) > Date.now() - 60_000))
    )
      continue;
    const { data: owner } = await admin
      .from("account_memberships")
      .select("user_id")
      .eq("account_id", ap.account_id)
      .eq("role", "owner")
      .eq("status", "active")
      .maybeSingle();
    if (owner === null) continue;
    await admin.from("network_operations").insert({
      account_id: ap.account_id,
      access_point_id: ap.id,
      created_by: owner.user_id,
      kind: "sync",
      payload: {},
    });
  }
}

/** Re-observe managed APs and clients; this never starts adoption or changes WiFi settings. */
export async function queueControllerObservations() {
  const admin = createAdminClient();
  const { data: accessPoints } = await admin
    .from("access_points")
    .select("id,account_id")
    .not("controller_mac", "is", null)
    .not("adoption_confirmed_at", "is", null)
    .limit(100);
  for (const ap of accessPoints ?? []) {
    const { data: latest, error } = await admin
      .from("network_operations")
      .select("status,updated_at")
      .eq("access_point_id", ap.id)
      .eq("kind", "refresh_clients")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (
      error ||
      (latest !== null &&
        (["queued", "running", "waiting"].includes(latest.status) ||
          new Date(latest.updated_at).getTime() > Date.now() - 60_000))
    )
      continue;
    const { data: owner } = await admin
      .from("account_memberships")
      .select("user_id")
      .eq("account_id", ap.account_id)
      .eq("role", "owner")
      .eq("status", "active")
      .maybeSingle();
    if (owner === null) continue;
    await admin.from("network_operations").insert({
      account_id: ap.account_id,
      access_point_id: ap.id,
      created_by: owner.user_id,
      kind: "refresh_clients",
      payload: {},
    });
  }
}

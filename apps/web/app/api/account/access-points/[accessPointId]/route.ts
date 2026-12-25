import { after } from "next/server";
import { getOwnerContext, record, stringValue } from "@/lib/account/owner";
import { sealCredential } from "@/lib/credentials";
import { ACCESS_POINT_FIELDS } from "@/lib/network/access-point-fields";
import { pendingConfirmedDevice } from "@/lib/network/direct-adoption";
import { OmadaApi, OmadaError } from "@/lib/network/omada-api";
import { runNetworkOperation } from "@/lib/network/operations";
import { controllerDeviceHost } from "@/lib/network/portal-address.mjs";
import { stickerMac } from "@/lib/network/registration";
import { resumeGuestRevocations } from "@/lib/network/revoke-guest";
import { createAdminClient } from "@/lib/supabase/admin";
export const maxDuration = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function DELETE(
  request: Request,
  context: { params: Promise<{ accessPointId: string }> },
) {
  const owner = await getOwnerContext(),
    { accessPointId } = await context.params;
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  if (!UUID.test(accessPointId))
    return Response.json({ error: "Access point not found." }, { status: 404 });
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== new URL(request.url).origin)
    return Response.json({ error: "Open HashiNet to remove this access point." }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > 1024)
    return Response.json({ error: "Removal request is too large." }, { status: 413 });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 1024)
    return Response.json({ error: "Removal request is too large." }, { status: 413 });
  let confirmed = false;
  try {
    confirmed = record(JSON.parse(raw) as unknown)?.confirmed === true;
  } catch {
    confirmed = false;
  }
  if (!confirmed)
    return Response.json({ error: "Confirm removal of this access point." }, { status: 400 });
  const found = await owner.supabase
    .from("access_points")
    .select("id")
    .eq("id", accessPointId)
    .eq("account_id", owner.accountId)
    .maybeSingle();
  if (found.error)
    return Response.json({ error: "Access-point storage is unavailable." }, { status: 503 });
  if (found.data === null)
    return Response.json({ error: "Access point not found." }, { status: 404 });
  const { data, error } = await owner.supabase.rpc("remove_access_point", {
    target_access_point_id: accessPointId,
  });
  if (error || data !== true)
    return Response.json(
      {
        error:
          error?.code === "P0001" &&
          error.message ===
            "An access-point operation is in progress. Wait for it to finish, then retry."
            ? error.message
            : "Could not remove this access point. Wait for current device operations to finish, then retry.",
      },
      { status: 409 },
    );
  after(async () => {
    await resumeGuestRevocations();
  });
  return Response.json({ removed: true }, { headers: { "Cache-Control": "private, no-store" } });
}
export async function GET(
  _request: Request,
  context: { params: Promise<{ accessPointId: string }> },
) {
  const owner = await getOwnerContext(),
    { accessPointId } = await context.params;
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  if (!UUID.test(accessPointId))
    return Response.json({ error: "Access point not found." }, { status: 404 });
  const found = await owner.supabase
    .from("access_points")
    .select("id")
    .is("removed_at", null)
    .eq("id", accessPointId)
    .eq("account_id", owner.accountId)
    .maybeSingle();
  if (found.data === null)
    return Response.json({ error: "Access point not found." }, { status: 404 });
  const host = controllerDeviceHost();
  if (host === null)
    return Response.json(
      { error: "HashiNet's controller address is not configured. Contact support." },
      { status: 503 },
    );
  const { data: site } = await owner.supabase
    .from("account_network_sites")
    .select("controller_site_id")
    .eq("account_id", owner.accountId)
    .maybeSingle();
  if (site?.controller_site_id === null || site === null)
    return Response.json(
      {
        informUrl: null,
        message: "Preparing your controller address. This page checks again automatically.",
      },
      { status: 202, headers: { "Cache-Control": "private, no-store" } },
    );
  try {
    const informUrl = await new OmadaApi().siteInformUrl(site.controller_site_id, host);
    return Response.json({ informUrl }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof OmadaError
            ? error.message
            : "The controller address is unavailable. Retry shortly.",
      },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
export async function POST(
  request: Request,
  context: { params: Promise<{ accessPointId: string }> },
) {
  const owner = await getOwnerContext(),
    { accessPointId } = await context.params;
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  if (!UUID.test(accessPointId))
    return Response.json({ error: "Access point not found." }, { status: 404 });
  const origin = request.headers.get("Origin");
  if (origin !== null && origin !== new URL(request.url).origin)
    return Response.json({ error: "Open HashiNet to manage this access point." }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > 8192)
    return Response.json({ error: "AP setup details are too large." }, { status: 413 });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 8192)
    return Response.json({ error: "AP setup details are too large." }, { status: 413 });
  let body: Record<string, unknown> | null = null;
  try {
    body = record(JSON.parse(raw) as unknown);
  } catch {
    body = null;
  }
  const action = body?.action;
  if (
    action !== "sync" &&
    action !== "onboard" &&
    action !== "firmware_check" &&
    action !== "firmware_upgrade" &&
    action !== "refresh_clients"
  )
    return Response.json({ error: "Choose an access-point action." }, { status: 400 });
  const target = stringValue(body?.targetVersion);
  if (action === "onboard") {
    if (controllerDeviceHost() === null)
      return Response.json(
        { error: "HashiNet's reachable controller address is not configured. Contact support." },
        { status: 503 },
      );
    const supplied =
      Object.hasOwn(body ?? {}, "deviceUsername") || Object.hasOwn(body ?? {}, "devicePassword");
    const username = stringValue(body?.deviceUsername),
      password = typeof body?.devicePassword === "string" ? body.devicePassword : null;
    if (
      supplied &&
      (body?.informConfigured !== true ||
        username === null ||
        username.length < 1 ||
        username.length > 64 ||
        password === null ||
        password.length < 1 ||
        password.length > 64)
    )
      return Response.json(
        {
          error:
            "Confirm you saved the Controller Inform address, and enter the AP's admin username and password (1–64 characters each).",
        },
        { status: 400 },
      );
    const found = await owner.supabase
      .from("access_points")
      .select(
        "serial_number,controller_mac,controller_site_id,adoption_confirmed_at,readoption_requested_at",
      )
      .eq("id", accessPointId)
      .eq("account_id", owner.accountId)
      .is("removed_at", null)
      .maybeSingle();
    const ap = found.data;
    if (found.error)
      return Response.json({ error: "Access-point storage is unavailable." }, { status: 503 });
    if (ap === null) return Response.json({ error: "Access point not found." }, { status: 404 });
    const admin = createAdminClient();
    let prepared: { data: boolean | null; error: unknown };
    if (ap.controller_mac !== null) {
      if (ap.readoption_requested_at !== null && !supplied) {
        // Only a stored owner-confirmed request may resume without resending credentials.
        prepared = { data: true, error: null };
      } else {
        if (
          !supplied ||
          username === null ||
          password === null ||
          body?.reconnectConfirmed !== true
        )
          return Response.json(
            {
              error:
                "Confirm reconnection and enter this AP's current admin username and password.",
            },
            { status: 400 },
          );
        const { data: site } = await owner.supabase
          .from("account_network_sites")
          .select("controller_site_id")
          .eq("account_id", owner.accountId)
          .maybeSingle();
        if (
          ap.adoption_confirmed_at === null ||
          ap.controller_site_id === null ||
          site?.controller_site_id !== ap.controller_site_id
        )
          return Response.json(
            { error: "The previously confirmed AP and account site must match. Contact support." },
            { status: 409 },
          );
        try {
          const candidate = pendingConfirmedDevice(
            await new OmadaApi().devices(ap.controller_site_id),
            ap.controller_site_id,
            ap.serial_number,
            ap.controller_mac,
          );
          if (candidate === null)
            return Response.json(
              {
                error:
                  "The controller does not currently report this exact AP as Pending in your account's site. Refresh its status first.",
              },
              { status: 409 },
            );
        } catch (error) {
          return Response.json(
            {
              error:
                error instanceof OmadaError
                  ? error.message
                  : "The controller could not verify this AP. Retry shortly.",
            },
            { status: 503 },
          );
        }
        prepared = await admin.rpc("prepare_access_point_readoption", {
          target_access_point_id: accessPointId,
          target_account_id: owner.accountId,
          target_user_id: owner.userId,
          target_controller_site_id: ap.controller_site_id,
          target_controller_mac: ap.controller_mac,
          target_username_ciphertext: sealCredential(username),
          target_password_ciphertext: sealCredential(password),
          target_inform_confirmed: body?.informConfigured === true,
        });
      }
    } else
      prepared = await admin.rpc("prepare_inform_adoption", {
        target_access_point_id: accessPointId,
        target_account_id: owner.accountId,
        target_user_id: owner.userId,
        target_username_ciphertext: supplied && username !== null ? sealCredential(username) : null,
        target_password_ciphertext: supplied && password !== null ? sealCredential(password) : null,
        target_inform_confirmed: body?.informConfigured === true,
      });
    if (prepared.error)
      return Response.json(
        {
          error:
            "Register this AP's sticker MAC, save its Controller Inform address, and provide its admin login before connecting it.",
        },
        { status: 409 },
      );
    if (prepared.data === false && supplied)
      return Response.json(
        {
          error:
            "An AP operation is in progress. Wait for its result before changing the admin login.",
        },
        { status: 409 },
      );
  }
  if (
    action === "firmware_upgrade" &&
    (body?.confirmed !== true || target === null || target.length > 128)
  )
    return Response.json(
      { error: "Confirm the exact compatible firmware version before upgrading." },
      { status: 400 },
    );
  const { data, error } = await owner.supabase.rpc("enqueue_network_operation", {
    target_access_point_id: accessPointId,
    target_kind: action,
    target_payload: action === "firmware_upgrade" ? { confirmed: true, targetVersion: target } : {},
  });
  if (error || data === null)
    return Response.json({ error: "Could not start this network operation." }, { status: 409 });
  after(async () => {
    await runNetworkOperation(data);
  });
  return Response.json({ operationId: data, status: "queued" }, { status: 202 });
}
export async function PATCH(
  request: Request,
  context: { params: Promise<{ accessPointId: string }> },
) {
  const owner = await getOwnerContext(),
    { accessPointId } = await context.params;
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  if (!UUID.test(accessPointId))
    return Response.json({ error: "Access point not found." }, { status: 404 });
  const body = record(await request.json().catch(() => null)),
    name = stringValue(body?.name),
    ssid = stringValue(body?.ssidName);
  if (
    name === null ||
    name.length < 1 ||
    name.length > 80 ||
    ssid === null ||
    Buffer.byteLength(ssid) < 1 ||
    Buffer.byteLength(ssid) > 32 ||
    ssid
      .split("")
      .some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  )
    return Response.json(
      { error: "Enter a valid access-point name and WiFi name." },
      { status: 400 },
    );
  const admin = createAdminClient();
  if (typeof body?.macAddress === "string" && body.macAddress.trim() !== "") {
    const address = stickerMac(body.macAddress);
    if (address === null)
      return Response.json({ error: "Enter a valid sticker MAC address." }, { status: 400 });
    const existing = await admin
      .from("access_points")
      .select("serial_number")
      .is("removed_at", null)
      .eq("id", accessPointId)
      .eq("account_id", owner.accountId)
      .maybeSingle();
    if (existing.data === null)
      return Response.json({ error: "Access point not found." }, { status: 404 });
    const changed = await admin.rpc("register_inform_access_point", {
      target_account_id: owner.accountId,
      target_user_id: owner.userId,
      target_serial: existing.data.serial_number,
      target_mac: address,
      target_name: name,
      target_ssid: ssid,
    });
    if (changed.error)
      return Response.json(
        {
          error:
            "Could not update registration. This MAC may already be registered, or an adoption attempt is still in progress.",
        },
        { status: 409 },
      );
  }
  const { data, error } = await admin
    .from("access_points")
    .update({ name, ssid_name: ssid, portal_applied_at: null })
    .eq("id", accessPointId)
    .eq("account_id", owner.accountId)
    .select(ACCESS_POINT_FIELDS)
    .is("removed_at", null)
    .maybeSingle();
  if (error || data === null)
    return Response.json({ error: "Could not update this access point." }, { status: 404 });
  if (data.controller_mac === null)
    return Response.json({ accessPoint: data, pendingController: true });
  const queued = await owner.supabase.rpc("enqueue_network_operation", {
    target_access_point_id: accessPointId,
    target_kind: "sync",
    target_payload: {},
  });
  const operationId = queued.data;
  if (operationId !== null)
    after(async () => {
      await runNetworkOperation(operationId);
    });
  return Response.json({ accessPoint: data, pendingController: true });
}

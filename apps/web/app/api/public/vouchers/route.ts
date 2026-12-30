import { createHmac } from "node:crypto";
import { after } from "next/server";
import { record, stringValue } from "@/lib/account/owner";
import { authorizeGuestSession } from "@/lib/network/authorize-guest";
import { readGuestConnection } from "@/lib/network/guest-connection";
import { createAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { sessionTokenHash, voucherDigest } from "@/lib/vouchers/codes";

export const runtime = "nodejs";
export const maxDuration = 60;
const PRIVATE = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 8192)
    return Response.json({ error: "Request is too large." }, { status: 413 });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 8192)
    return Response.json({ error: "Request is too large." }, { status: 413 });
  let body: Record<string, unknown> | null = null;
  try {
    body = record(JSON.parse(raw) as unknown);
  } catch {
    body = null;
  }
  const portalId = stringValue(body?.portalId),
    code = stringValue(body?.code),
    token = stringValue(body?.token);
  const context =
    portalId === null ? null : readGuestConnection(stringValue(body?.connectionTicket), portalId);
  if (
    portalId === null ||
    !UUID.test(portalId) ||
    code === null ||
    !/^[0-9]{6}$/.test(code) ||
    token === null ||
    !/^[0-9a-f]{64}$/i.test(token)
  ) {
    return Response.json(
      { error: "Enter six digits while connected to this WiFi network." },
      { status: 400 },
    );
  }
  if (context === null)
    return Response.json(
      { error: "Refresh this WiFi sign-in page to identify your device, then try the code again." },
      { status: 400 },
    );
  try {
    const admin = createAdminClient();
    const { data: account } = await admin
      .from("accounts")
      .select("id")
      .eq("public_portal_id", portalId)
      .eq("status", "active")
      .maybeSingle();
    if (account === null)
      return Response.json({ error: "WiFi page is unavailable." }, { status: 404 });
    const portalResult = await admin
      .from("portal_settings")
      .select("published,published_show_vouchers")
      .eq("account_id", account.id)
      .maybeSingle();
    let portal = portalResult.data;
    let portalError = portalResult.error;
    if (isMissingSchemaObject(portalError)) {
      const legacy = await admin
        .from("portal_settings")
        .select("published")
        .eq("account_id", account.id)
        .maybeSingle();
      portal = legacy.data === null ? null : { ...legacy.data, published_show_vouchers: null };
      portalError = legacy.error;
    }
    if (portalError || portal === null)
      return Response.json(
        { error: "Voucher service is temporarily unavailable." },
        { status: 503 },
      );
    if (!portal.published || portal.published_show_vouchers === false)
      return Response.json(
        { error: "This WiFi portal is not accepting vouchers right now." },
        { status: 409 },
      );
    const rateKey = process.env.SUPABASE_SECRET_KEY ?? "";
    const fingerprint = createHmac("sha256", rateKey)
      .update(`voucher:${context.siteId}:${context.clientMac}`)
      .digest("hex");
    const { data: allowed, error: rateError } = await admin.rpc("reserve_public_checkout_attempt", {
      target_account_id: account.id,
      target_phone_hash: fingerprint,
    });
    if (rateError)
      return Response.json(
        { error: "Voucher service is temporarily unavailable." },
        { status: 503 },
      );
    if (allowed !== true)
      return Response.json(
        { error: "Too many attempts. Wait a few minutes and try again." },
        { status: 429, headers: { "Retry-After": "300" } },
      );
    const { data: sessionId, error } = await admin.rpc("redeem_voucher", {
      target_account_id: account.id,
      target_code_digest: voucherDigest(account.id, code),
      target_token_hash: sessionTokenHash(token),
      target_client_mac: context.clientMac,
      target_ap_mac: context.apMac,
      target_client_ip: context.clientIp,
      target_ssid_name: context.ssidName,
      target_radio_id: context.radioId,
      target_site_id: context.siteId,
      target_timestamp_ms: context.timestampMs,
    });
    if (error || sessionId === null)
      return Response.json(
        { error: "This voucher is invalid, already used, or this WiFi is not ready." },
        { status: 409 },
      );
    after(async () => {
      await authorizeGuestSession(sessionId);
    });
    return Response.json({ status: "access_pending" }, { status: 202, headers: PRIVATE });
  } catch {
    return Response.json({ error: "Voucher activation is not configured yet." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!/^[0-9a-f]{64}$/i.test(token))
    return Response.json({ error: "Connection not found." }, { status: 404 });
  try {
    const admin = createAdminClient();
    const { data: session } = await admin
      .from("guest_device_sessions")
      .select("id, account_id, state, access_expires_at, controller_confirmed_at")
      .eq("token_hash", sessionTokenHash(token))
      .eq("access_method", "voucher")
      .maybeSingle();
    if (session === null) return Response.json({ error: "Connection not found." }, { status: 404 });
    const { data: voucher } = await admin
      .from("vouchers")
      .select("package_name_snapshot, duration_minutes_snapshot")
      .eq("device_session_id", session.id)
      .eq("account_id", session.account_id)
      .maybeSingle();
    const expired =
      session.state === "expired" ||
      (session.access_expires_at !== null &&
        new Date(session.access_expires_at).getTime() <= Date.now());
    const status = expired
      ? "expired"
      : session.state === "online" && session.controller_confirmed_at !== null
        ? "online"
        : "access_pending";
    if (status === "access_pending")
      after(async () => {
        await authorizeGuestSession(session.id);
      });
    return Response.json(
      {
        status,
        expiresAt: session.access_expires_at,
        packageName: voucher?.package_name_snapshot ?? "WiFi access",
        durationMinutes: voucher?.duration_minutes_snapshot ?? 0,
      },
      { headers: PRIVATE },
    );
  } catch {
    return Response.json(
      { error: "Connection status is temporarily unavailable." },
      { status: 503 },
    );
  }
}

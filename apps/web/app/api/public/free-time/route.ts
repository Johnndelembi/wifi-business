import { createHmac } from "node:crypto";
import { after } from "next/server";
import { record, stringValue } from "@/lib/account/owner";
import { authorizeGuestSession } from "@/lib/network/authorize-guest";
import { readGuestConnection } from "@/lib/network/guest-connection";
import { createAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { sessionTokenHash } from "@/lib/vouchers/codes";

export const runtime = "nodejs";
export const maxDuration = 60;
const PRIVATE = { "Cache-Control": "private, no-store" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 4096)
    return Response.json({ error: "Request is too large." }, { status: 413 });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 4096)
    return Response.json({ error: "Request is too large." }, { status: 413 });
  let body: Record<string, unknown> | null = null;
  try {
    body = record(JSON.parse(raw) as unknown);
  } catch {
    body = null;
  }
  const portalId = stringValue(body?.portalId);
  const token = stringValue(body?.token);
  if (portalId === null || !UUID.test(portalId) || token === null || !/^[0-9a-f]{64}$/i.test(token))
    return Response.json({ error: "Refresh this WiFi page and try again." }, { status: 400 });
  const context = readGuestConnection(stringValue(body?.connectionTicket), portalId);
  if (context === null)
    return Response.json(
      { error: "Check this device with the WiFi controller again." },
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
    const rateKey = process.env.SUPABASE_SECRET_KEY ?? "";
    const fingerprint = createHmac("sha256", rateKey)
      .update(`free:${context.siteId}:${context.clientMac}`)
      .digest("hex");
    const { data: allowed, error: rateError } = await admin.rpc("reserve_public_checkout_attempt", {
      target_account_id: account.id,
      target_phone_hash: fingerprint,
    });
    if (rateError)
      return Response.json({ error: "Free time is temporarily unavailable." }, { status: 503 });
    if (allowed !== true)
      return Response.json(
        { error: "Too many attempts. Wait a few minutes and try again." },
        { status: 429, headers: { ...PRIVATE, "Retry-After": "300" } },
      );
    const { data: sessionId, error } = await admin.rpc("claim_free_time", {
      target_account_id: account.id,
      target_token_hash: sessionTokenHash(token),
      target_client_mac: context.clientMac,
      target_ap_mac: context.apMac,
      target_client_ip: context.clientIp,
      target_ssid_name: context.ssidName,
      target_radio_id: context.radioId,
      target_site_id: context.siteId,
      target_timestamp_ms: context.timestampMs,
    });
    if (error && isMissingSchemaObject(error))
      return Response.json({ error: "Free time is temporarily unavailable." }, { status: 503 });
    if (error || sessionId === null)
      return Response.json(
        {
          error: "Free time is no longer available for this device. Choose another way to connect.",
        },
        { status: 409, headers: PRIVATE },
      );
    after(async () => {
      await authorizeGuestSession(sessionId);
    });
    return Response.json({ status: "access_pending" }, { status: 202, headers: PRIVATE });
  } catch {
    return Response.json({ error: "Free time is temporarily unavailable." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!/^[0-9a-f]{64}$/i.test(token))
    return Response.json({ error: "Connection not found." }, { status: 404, headers: PRIVATE });
  try {
    const admin = createAdminClient();
    const { data: session } = await admin
      .from("guest_device_sessions")
      .select("id,account_id,state,expires_at,access_expires_at,controller_confirmed_at")
      .eq("token_hash", sessionTokenHash(token))
      .eq("access_method", "free_time")
      .maybeSingle();
    if (session === null)
      return Response.json({ error: "Connection not found." }, { status: 404, headers: PRIVATE });
    const { data: claim } = await admin
      .from("free_time_claims")
      .select("duration_minutes_snapshot")
      .eq("account_id", session.account_id)
      .eq("device_session_id", session.id)
      .maybeSingle();
    const expired =
      session.state === "expired" ||
      (session.access_expires_at !== null &&
        new Date(session.access_expires_at).getTime() <= Date.now()) ||
      (session.controller_confirmed_at === null &&
        new Date(session.expires_at).getTime() <= Date.now());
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
        durationMinutes: claim?.duration_minutes_snapshot ?? 0,
      },
      { headers: PRIVATE },
    );
  } catch {
    return Response.json(
      { error: "Connection status is temporarily unavailable." },
      { status: 503, headers: PRIVATE },
    );
  }
}

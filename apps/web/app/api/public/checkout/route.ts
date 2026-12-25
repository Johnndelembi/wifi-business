import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { after } from "next/server";
import { record, stringValue } from "@/lib/account/owner";
import { normalizeTanzaniaPhone } from "@/lib/auth/phone";
import { authorizeGuestSession } from "@/lib/network/authorize-guest";
import { readGuestConnection } from "@/lib/network/guest-connection";
import { NuruPayClient } from "@/lib/payments/nurupay";
import { createAdminClient } from "@/lib/supabase/admin";

function hashToken(token: string) {
  return `\\x${createHash("sha256").update(token).digest("hex")}`;
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > 16_384) {
    return Response.json({ error: "Checkout request is too large." }, { status: 413 });
  }
  const rawBody = new Uint8Array(await request.arrayBuffer());
  if (rawBody.byteLength > 16_384) {
    return Response.json({ error: "Checkout request is too large." }, { status: 413 });
  }
  let parsedBody: unknown = null;
  try {
    parsedBody = JSON.parse(Buffer.from(rawBody).toString("utf8")) as unknown;
  } catch {
    parsedBody = null;
  }
  const body = record(parsedBody);
  const portalId = stringValue(body?.portalId);
  const packageId = stringValue(body?.packageId);
  const phoneInput = stringValue(body?.phone);
  const portalContext =
    portalId === null ? null : readGuestConnection(stringValue(body?.connectionTicket), portalId);
  const phone = phoneInput === null ? null : normalizeTanzaniaPhone(phoneInput);
  if (
    portalId === null ||
    packageId === null ||
    phone === null ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(portalId) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(packageId)
  ) {
    return Response.json(
      { error: "Enter a valid mobile number and choose a package." },
      { status: 400 },
    );
  }
  if (portalContext === null) {
    return Response.json(
      { error: "Refresh this WiFi sign-in page to identify your device before paying." },
      { status: 400 },
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  let payments: NuruPayClient;
  try {
    admin = createAdminClient();
    payments = new NuruPayClient();
  } catch {
    return Response.json({ error: "Online payments are not configured." }, { status: 503 });
  }

  const { data: account } = await admin
    .from("accounts")
    .select("id, name")
    .eq("public_portal_id", portalId)
    .eq("status", "active")
    .maybeSingle();
  if (account === null)
    return Response.json({ error: "This WiFi portal is not available." }, { status: 404 });

  const { data: portal } = await admin
    .from("portal_settings")
    .select("published, published_show_packages")
    .eq("account_id", account.id)
    .maybeSingle();
  if (portal === null || !portal.published || !portal.published_show_packages) {
    return Response.json(
      { error: "This WiFi portal is not taking online payments." },
      { status: 409 },
    );
  }

  const { data: selectedPackage } = await admin
    .from("voucher_packages")
    .select("id, name, price_tzs, duration_minutes, device_limit, speed_limit_mbps, data_limit_mb")
    .eq("id", packageId)
    .eq("account_id", account.id)
    .eq("status", "active")
    .maybeSingle();
  if (selectedPackage === null) {
    return Response.json({ error: "That package is no longer available." }, { status: 404 });
  }

  const { data: accessPoint } = await admin
    .from("access_points")
    .select("id")
    .is("removed_at", null)
    .eq("account_id", account.id)
    .eq("controller_site_id", portalContext.siteId)
    .eq("controller_mac", portalContext.apMac)
    .eq("ssid_name", portalContext.ssidName)
    .eq("status", "connected")
    .not("portal_applied_at", "is", null)
    .maybeSingle();
  if (accessPoint === null) {
    return Response.json(
      { error: "This WiFi access point is not connected to HashiNet yet." },
      { status: 409 },
    );
  }

  const rateKey = process.env.SUPABASE_SECRET_KEY;
  if (!rateKey) {
    return Response.json({ error: "Online payments are not configured." }, { status: 503 });
  }
  const phoneHash = createHmac("sha256", rateKey).update(phone).digest("hex");
  const { data: allowed, error: rateError } = await admin.rpc("reserve_public_checkout_attempt", {
    target_account_id: account.id,
    target_phone_hash: phoneHash,
  });
  if (rateError) {
    return Response.json(
      { error: "Online payments are temporarily unavailable." },
      { status: 503 },
    );
  }
  if (!allowed) {
    return Response.json(
      { error: "Too many payment requests. Wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  const token = randomBytes(32).toString("base64url");
  const { data: deviceSession, error: sessionError } = await admin
    .from("guest_device_sessions")
    .insert({
      account_id: account.id,
      token_hash: hashToken(token),
      device_reference: portalContext.clientMac,
      access_point_reference: portalContext.apMac,
      omada_client_ip: portalContext.clientIp,
      omada_ssid_name: portalContext.ssidName,
      omada_radio_id: portalContext.radioId,
      omada_site_id: portalContext.siteId,
      omada_timestamp_ms: portalContext.timestampMs,
    })
    .select("id")
    .single();
  if (sessionError || deviceSession === null) {
    return Response.json({ error: "Could not start this payment. Try again." }, { status: 500 });
  }

  const reference = `hn-${randomUUID()}`;
  const { data: payment, error: paymentError } = await admin
    .from("payments")
    .insert({
      account_id: account.id,
      package_id: selectedPackage.id,
      package_name_snapshot: selectedPackage.name,
      duration_minutes_snapshot: selectedPackage.duration_minutes,
      speed_limit_mbps_snapshot: selectedPackage.speed_limit_mbps,
      data_limit_mb_snapshot: selectedPackage.data_limit_mb,
      amount_tzs: selectedPackage.price_tzs,
      customer_phone: phone,
      reference,
      provider_mode: payments.mode(),
      device_session_id: deviceSession.id,
    })
    .select("id")
    .single();
  if (paymentError || payment === null) {
    await admin.from("guest_device_sessions").delete().eq("id", deviceSession.id);
    return Response.json({ error: "Could not start this payment. Try again." }, { status: 500 });
  }

  try {
    const collection = await payments.createCollection({
      amount: selectedPackage.price_tzs,
      phone,
      reference,
      idempotencyKey: randomUUID(),
      orderId: payment.id,
      description: `HashiNet WiFi · ${account.name}`.slice(0, 255),
    });
    const { error: linkError } = await admin
      .from("payments")
      .update({ provider_collection_id: collection.collectionId, status: "pending" })
      .eq("id", payment.id)
      .eq("status", "created");
    if (linkError) {
      return Response.json({ paymentId: payment.id, token, status: "pending" }, { status: 202 });
    }
    return Response.json({ paymentId: payment.id, token, status: "pending" }, { status: 202 });
  } catch {
    // A timeout can happen after NuruPay created the collection. Keep this payment open
    // so a delayed success webhook can still be matched and return the guest's status token.
    return Response.json({ paymentId: payment.id, token, status: "created" }, { status: 202 });
  }
}

export async function GET(request: Request) {
  const authorizationHeader = request.headers.get("Authorization");
  const token = authorizationHeader?.startsWith("Bearer ") ? authorizationHeader.slice(7) : null;
  if (token === null || token.length < 32 || token.length > 64) {
    return Response.json({ error: "Payment session not found." }, { status: 404 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return Response.json({ error: "Payment status is temporarily unavailable." }, { status: 503 });
  }

  const { data: deviceSession } = await admin
    .from("guest_device_sessions")
    .select("id, expires_at, state")
    .eq("token_hash", hashToken(token))
    .eq("access_method", "payment")
    .maybeSingle();
  if (deviceSession === null)
    return Response.json({ error: "Payment session not found." }, { status: 404 });

  after(async () => {
    await authorizeGuestSession(deviceSession.id);
  });

  const { data: payment } = await admin
    .from("payments")
    .select(
      "status, package_name_snapshot, duration_minutes_snapshot, amount_tzs, provider_fee_tzs",
    )
    .eq("device_session_id", deviceSession.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (payment === null)
    return Response.json({ error: "Payment session not found." }, { status: 404 });

  const { data: accessGrant } = await admin
    .from("device_access_authorizations")
    .select("status, controller_confirmed_at, access_expires_at, revocation_requested_at")
    .eq("device_session_id", deviceSession.id)
    .maybeSingle();
  const accessExpired =
    accessGrant !== null &&
    accessGrant.access_expires_at !== null &&
    new Date(accessGrant.access_expires_at).getTime() <= Date.now();
  const revocationRequested = accessGrant?.revocation_requested_at ?? null;
  const accessEnded =
    accessExpired || deviceSession.state === "expired" || revocationRequested !== null;
  const status =
    accessEnded && payment.status === "succeeded"
      ? "access_ended"
      : accessExpired
        ? "expired"
        : accessGrant?.status === "online" && accessGrant.controller_confirmed_at !== null
          ? "online"
          : payment.status === "succeeded"
            ? "paid_waiting_for_controller"
            : new Date(deviceSession.expires_at).getTime() < Date.now()
              ? "expired"
              : payment.status;

  return Response.json({
    status,
    packageName: payment.package_name_snapshot,
    amountTzs: payment.amount_tzs,
    durationMinutes: payment.duration_minutes_snapshot,
  });
}

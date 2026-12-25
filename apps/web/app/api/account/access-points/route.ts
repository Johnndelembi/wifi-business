import { after } from "next/server";
import { getOwnerContext, record, stringValue } from "@/lib/account/owner";
import { ACCESS_POINT_FIELDS } from "@/lib/network/access-point-fields";
import { resumeNetworkOperations, runNetworkOperation } from "@/lib/network/operations";
import { stickerMac, stickerSerial } from "@/lib/network/registration";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;
export async function GET() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const [aps, ops] = await Promise.all([
    owner.supabase
      .from("access_points")
      .select(ACCESS_POINT_FIELDS)
      .is("removed_at", null)
      .eq("account_id", owner.accountId)
      .order("created_at", { ascending: false }),
    owner.supabase
      .from("network_operations")
      .select("id,access_point_id,kind,status,message,created_at")
      .eq("account_id", owner.accountId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (aps.error)
    return Response.json(
      { error: "Access-point storage is unavailable. Apply the approved workspace migration." },
      { status: 503 },
    );
  after(async () => {
    await resumeNetworkOperations(owner.accountId);
  });
  return Response.json(
    { accessPoints: aps.data ?? [], operations: ops.data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > 8192)
    return Response.json({ error: "Access-point details are too large." }, { status: 413 });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 8192)
    return Response.json({ error: "Access-point details are too large." }, { status: 413 });
  let body: Record<string, unknown> | null = null;
  try {
    body = record(JSON.parse(raw) as unknown);
  } catch {
    body = null;
  }
  const serial = stickerSerial(body?.serialNumber),
    mac = stickerMac(body?.macAddress);
  const name = stringValue(body?.name),
    ssid = stringValue(body?.ssidName);
  if (
    serial === null ||
    (body?.macAddress !== null &&
      body?.macAddress !== "" &&
      typeof body?.macAddress === "string" &&
      body.macAddress.trim() !== "" &&
      mac === null) ||
    (body?.macAddress !== null &&
      typeof body?.macAddress !== "string" &&
      "macAddress" in (body ?? {})) ||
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
      {
        error:
          "Enter the sticker serial number, access-point name and WiFi name. The optional MAC must be valid when provided.",
      },
      { status: 400 },
    );
  try {
    const admin = createAdminClient();
    const { data: accessPointId, error } = await admin.rpc("register_inform_access_point", {
      target_account_id: owner.accountId,
      target_user_id: owner.userId,
      target_serial: serial,
      target_mac: mac,
      target_name: name,
      target_ssid: ssid,
    });
    if (error || accessPointId === null) {
      const message =
        error?.code === "23505" || error?.message.includes("already registered")
          ? "This serial number or MAC is already registered. Refresh your devices or contact support."
          : error?.message.includes("in progress")
            ? "Setup is already in progress for this AP. Wait for its result before editing registration."
            : error?.message.includes("identity cannot be changed")
              ? "An attempted or verified AP identity cannot be changed. Check the sticker details or contact support."
              : "Could not register this AP. Check the database migration and account access.";
      return Response.json({ error: message }, { status: 409 });
    }
    const saved = await admin
      .from("access_points")
      .select(ACCESS_POINT_FIELDS)
      .is("removed_at", null)
      .eq("id", accessPointId)
      .eq("account_id", owner.accountId)
      .single();
    if (saved.error || saved.data === null) throw new Error("AP storage unavailable");
    const queued = await owner.supabase.rpc("enqueue_network_operation", {
      target_access_point_id: accessPointId,
      target_kind: "onboard",
      target_payload: {},
    });
    if (queued.error || queued.data === null)
      return Response.json(
        {
          error:
            "Registration was saved, but discovery could not start. Submit the registration again to retry.",
        },
        { status: 503 },
      );
    const operationId = queued.data;
    after(async () => {
      await runNetworkOperation(operationId);
    });
    return Response.json(
      { accessPoint: saved.data, operationId: queued.data, setupQueued: queued.error === null },
      {
        status: 201,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  } catch {
    return Response.json(
      {
        error:
          "Secure AP storage or controller setup is unavailable. Check the workspace migration and server configuration.",
      },
      { status: 503 },
    );
  }
}

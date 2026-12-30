import { currentDeviceReading } from "./device-usage.ts";
import type { getOwnerContext } from "./owner.ts";
import { OmadaApi } from "../network/omada-api.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE = { "Cache-Control": "private, no-store" };
type Owner = NonNullable<Awaited<ReturnType<typeof getOwnerContext>>>;

export function validDeviceSessionId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID.test(value);
}

async function dataCapMb(owner: Owner, sessionId: string) {
  const { data: authorization, error } = await owner.supabase
    .from("device_access_authorizations")
    .select("voucher_id,payment_id,binding_id,free_time_claim_id")
    .eq("account_id", owner.accountId)
    .eq("device_session_id", sessionId)
    .maybeSingle();
  if (error) throw new Error("Could not read the device's data cap.");
  if (authorization === null) return null;

  const snapshot =
    authorization.voucher_id !== null
      ? await owner.supabase
          .from("vouchers")
          .select("data_limit_mb_snapshot")
          .eq("account_id", owner.accountId)
          .eq("id", authorization.voucher_id)
          .maybeSingle()
      : authorization.payment_id !== null
        ? await owner.supabase
            .from("payments")
            .select("data_limit_mb_snapshot")
            .eq("account_id", owner.accountId)
            .eq("id", authorization.payment_id)
            .maybeSingle()
        : authorization.binding_id !== null
          ? await owner.supabase
              .from("device_bindings")
              .select("data_limit_mb_snapshot")
              .eq("account_id", owner.accountId)
              .eq("id", authorization.binding_id)
              .maybeSingle()
          : await owner.supabase
              .from("free_time_claims")
              .select("data_limit_mb_snapshot")
              .eq("account_id", owner.accountId)
              .eq("id", authorization.free_time_claim_id ?? "")
              .maybeSingle();
  if (snapshot.error || snapshot.data === null)
    throw new Error("Could not read the device's data cap.");
  return snapshot.data.data_limit_mb_snapshot;
}

export async function readDeviceUsage(owner: Owner, sessionId: string) {
  const { data: session, error } = await owner.supabase
    .from("account_device_sessions")
    .select(
      "device_reference,access_point_reference,omada_site_id,omada_ssid_name,controller_confirmed_at,access_expires_at,state",
    )
    .eq("account_id", owner.accountId)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return Response.json({ error: "Could not load device usage." }, { status: 503 });
  if (session === null)
    return Response.json({ error: "Device session not found." }, { status: 404 });

  const capPromise = dataCapMb(owner, sessionId);
  const usagePromise = (async () => {
    if (
      session.device_reference === null ||
      session.access_point_reference === null ||
      session.omada_site_id === null ||
      session.omada_ssid_name === null
    )
      return null;
    try {
      const clients = await new OmadaApi().clients(session.omada_site_id);
      return currentDeviceReading(
        clients,
        session.device_reference,
        session.access_point_reference,
        session.omada_ssid_name,
      );
    } catch {
      return null;
    }
  })();
  const [capResult, readingResult] = await Promise.allSettled([capPromise, usagePromise]);
  if (capResult.status === "rejected")
    return Response.json({ error: "Could not load device usage." }, { status: 503 });

  const reading = readingResult.status === "fulfilled" ? readingResult.value : null;
  const accessIsCurrent =
    session.controller_confirmed_at !== null &&
    session.state === "online" &&
    session.access_expires_at !== null &&
    new Date(session.access_expires_at).getTime() > Date.now();
  return Response.json(
    {
      usage: accessIsCurrent ? (reading?.usage ?? null) : null,
      deviceName: reading?.deviceName ?? null,
      dataCapMb: capResult.value,
      checkedAt: new Date().toISOString(),
    },
    { headers: PRIVATE },
  );
}

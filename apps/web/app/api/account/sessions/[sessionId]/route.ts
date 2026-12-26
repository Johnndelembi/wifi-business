import { getOwnerContext } from "@/lib/account/owner";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { sessionId } = await params;
  if (!UUID.test(sessionId))
    return Response.json({ error: "Invalid device session." }, { status: 400 });

  const { data: session, error } = await owner.supabase
    .from("account_device_sessions")
    .select("*")
    .eq("account_id", owner.accountId)
    .eq("id", sessionId)
    .maybeSingle();
  if (error) return Response.json({ error: "Could not load device details." }, { status: 503 });
  if (session === null)
    return Response.json({ error: "Device session not found." }, { status: 404 });

  const { data: context, error: contextError } = await owner.supabase
    .from("guest_device_sessions")
    .select("omada_client_ip,omada_radio_id,omada_timestamp_ms")
    .eq("account_id", owner.accountId)
    .eq("id", sessionId)
    .maybeSingle();
  if (contextError || context === null)
    return Response.json({ error: "Could not load device details." }, { status: 503 });

  const starts: string[] = [];
  let historyAvailable = true;
  if (session.device_reference !== null) {
    // One day of margin covers the local calendar boundary in Dar es Salaam.
    const now = Date.now();
    const cutoff = new Date(now - 31 * 86_400_000).toISOString();
    const batchSize = 1000;
    for (let offset = 0; ; offset += batchSize) {
      const { data, error: historyError } = await owner.supabase
        .from("guest_device_sessions")
        .select("controller_confirmed_at")
        .eq("account_id", owner.accountId)
        .eq("device_reference", session.device_reference)
        .gte("controller_confirmed_at", cutoff)
        .lte("controller_confirmed_at", new Date(now).toISOString())
        .order("controller_confirmed_at", { ascending: true })
        .order("id")
        .range(offset, offset + batchSize - 1);
      if (historyError)
        return Response.json({ error: "Could not load device history." }, { status: 503 });
      for (const item of data ?? []) {
        if (item.controller_confirmed_at !== null) starts.push(item.controller_confirmed_at);
      }
      if ((data?.length ?? 0) < batchSize) break;
      if (offset >= 19_000) {
        historyAvailable = false;
        starts.length = 0;
        break;
      }
    }
  }

  return Response.json(
    { session, context, starts, historyAvailable },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

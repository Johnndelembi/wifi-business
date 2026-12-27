import { after } from "next/server";
import { getOwnerContext } from "@/lib/account/owner";
import { runNetworkOperation } from "@/lib/network/operations";

export async function GET(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const offset = Number(params.get("offset") ?? 0),
    status = params.get("status") ?? "";
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1_000_000 ||
    ![
      "",
      "online",
      "offline",
      "unknown",
      "authorized",
      "revocation_pending",
      "unauthenticated",
      "access_pending",
    ].includes(status)
  ) {
    return Response.json({ error: "Invalid session filters." }, { status: 400 });
  }
  let query = owner.supabase
    .from("account_device_sessions")
    .select("*", { count: "exact" })
    .eq("account_id", owner.accountId)
    .neq("state", "expired")
    .neq("state", "checkout")
    .or(`access_expires_at.is.null,access_expires_at.gt.${new Date().toISOString()}`)
    .order("created_at", { ascending: false })
    .order("id");
  if (status === "online" || status === "offline" || status === "unknown")
    query = query.eq("state", "online").eq("connection_state", status);
  else if (status !== "") query = query.eq("state", status === "authorized" ? "online" : status);
  const [{ data, error, count }, pending] = await Promise.all([
    query.range(offset, offset + 9),
    owner.supabase
      .from("network_operations")
      .select("id", { count: "exact", head: true })
      .eq("account_id", owner.accountId)
      .eq("kind", "refresh_clients")
      .in("status", ["queued", "running"]),
  ]);
  if (error) return Response.json({ error: "Could not load device sessions." }, { status: 503 });
  return Response.json(
    {
      rows: data ?? [],
      total: count ?? 0,
      hasMore: offset + (data?.length ?? 0) < (count ?? 0),
      refreshing: (pending.count ?? 0) > 0,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export const maxDuration = 300;
export async function POST() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { data, error } = await owner.supabase
    .from("access_points")
    .select("id")
    .is("removed_at", null)
    .eq("account_id", owner.accountId)
    .not("controller_mac", "is", null)
    .not("adoption_confirmed_at", "is", null)
    .limit(50);
  if (error) return Response.json({ error: "Could not load access points." }, { status: 503 });
  const jobs: string[] = [];
  for (const ap of data ?? []) {
    const result = await owner.supabase.rpc("enqueue_network_operation", {
      target_access_point_id: ap.id,
      target_kind: "refresh_clients",
      target_payload: {},
    });
    if (result.error)
      return Response.json({ error: "Could not queue a device refresh." }, { status: 503 });
    if (result.data !== null) jobs.push(result.data);
  }
  after(async () => {
    for (const id of jobs) await runNetworkOperation(id);
  });
  return Response.json({ queued: jobs.length }, { status: 202 });
}

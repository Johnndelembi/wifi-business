import { after } from "next/server";
import { getOwnerContext } from "@/lib/account/owner";
import { resumeNetworkOperations, runNetworkOperation } from "@/lib/network/operations";
export const maxDuration = 300;
export async function GET() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { data, error } = await owner.supabase
    .from("access_points")
    .select(
      "id,name,model,hardware_version,region,firmware_version,latest_firmware_version,firmware_checked_at,firmware_release_notes,firmware_upgrade_target,status",
    )
    .is("removed_at", null)
    .eq("account_id", owner.accountId)
    .order("created_at");
  if (error) return Response.json({ error: "Could not load firmware status." }, { status: 503 });
  after(async () => {
    await resumeNetworkOperations(owner.accountId);
  });
  return Response.json(
    { devices: data ?? [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { data, error } = await owner.supabase
    .from("access_points")
    .select("id")
    .is("removed_at", null)
    .eq("account_id", owner.accountId)
    .limit(50);
  if (error) return Response.json({ error: "Could not load access points." }, { status: 503 });
  const jobs: string[] = [];
  for (const ap of data ?? []) {
    const result = await owner.supabase.rpc("enqueue_network_operation", {
      target_access_point_id: ap.id,
      target_kind: "firmware_check",
      target_payload: {},
    });
    if (result.error)
      return Response.json({ error: "Could not queue firmware checks." }, { status: 503 });
    if (result.data !== null) jobs.push(result.data);
  }
  after(async () => {
    for (const job of jobs) await runNetworkOperation(job);
  });
  return Response.json({ queued: jobs.length }, { status: 202 });
}

import { getOwnerContext } from "@/lib/account/owner";

export async function GET() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { data, error } = await owner.supabase.rpc("owner_overview", {});
  if (error || data === null)
    return Response.json(
      { error: "Dashboard storage is unavailable. Check the workspace migration." },
      { status: 503 },
    );
  return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

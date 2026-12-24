import { getOwnerContext, record, stringValue } from "@/lib/account/owner";

export async function GET() {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { data, error } = await owner.supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", owner.userId)
    .single();
  if (error || data === null)
    return Response.json({ error: "Could not load account profile." }, { status: 503 });
  return Response.json(
    { fullName: data.full_name, email: data.email, businessName: owner.account.name },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function PATCH(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const body = record(await request.json().catch(() => null));
  const name = stringValue(body?.fullName),
    business = stringValue(body?.businessName);
  if (
    name === null ||
    name.length < 1 ||
    name.length > 100 ||
    business === null ||
    business.length < 2 ||
    business.length > 160
  ) {
    return Response.json({ error: "Enter your name and business name." }, { status: 400 });
  }
  const { error } = await owner.supabase.rpc("save_account_profile", {
    target_full_name: name,
    target_business_name: business,
  });
  if (error) return Response.json({ error: "Could not save account profile." }, { status: 503 });
  return Response.json({ saved: true });
}

import { getOwnerContext } from "@/lib/account/owner";

export async function GET(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const params = new URL(request.url).searchParams,
    offset = Number(params.get("offset") ?? 0);
  const search = (params.get("search") ?? "").trim();
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1_000_000 ||
    search.length > 40 ||
    !/^[0-9a-f:+\- ]*$/i.test(search)
  ) {
    return Response.json({ error: "Search by mobile number or device address." }, { status: 400 });
  }
  let query = owner.supabase
    .from("account_guest_history")
    .select("*", { count: "exact" })
    .eq("account_id", owner.accountId)
    .order("last_visit_at", { ascending: false })
    .order("device_reference");
  if (search !== "")
    query = query.or(`mobile_number.ilike.%${search}%,device_reference.ilike.%${search}%`);
  const { data, error, count } = await query.range(offset, offset + 49);
  if (error) return Response.json({ error: "Could not load guest history." }, { status: 503 });
  return Response.json(
    { rows: data ?? [], total: count ?? 0, hasMore: offset + (data?.length ?? 0) < (count ?? 0) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

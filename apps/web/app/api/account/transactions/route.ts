import { getOwnerContext } from "@/lib/account/owner";

function dateBoundary(value: string | null, end: boolean) {
  if (value === null || value === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  const boundary = new Date(`${value}T00:00:00+03:00`);
  return new Date(boundary.getTime() + (end ? 86_400_000 : 0)).toISOString();
}

export async function GET(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const params = new URL(request.url).searchParams,
    offset = Number(params.get("offset") ?? 0);
  const status = params.get("status") ?? "",
    search = (params.get("search") ?? "").trim();
  const from = dateBoundary(params.get("from"), false),
    to = dateBoundary(params.get("to"), true);
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1_000_000 ||
    !["", "created", "pending", "succeeded", "failed", "expired"].includes(status) ||
    search.length > 100 ||
    from === false ||
    to === false ||
    (from !== null && to !== null && from >= to)
  ) {
    return Response.json(
      { error: "Check the transaction filters and date range." },
      { status: 400 },
    );
  }
  const { data, error } = await owner.supabase.rpc("search_account_transactions", {
    target_search: search,
    target_status: status,
    target_from: from,
    target_to: to,
    target_offset: offset,
  });
  if (error) return Response.json({ error: "Could not load transactions." }, { status: 503 });
  const rows = data ?? [];
  return Response.json(
    { rows: rows.slice(0, 50), hasMore: rows.length > 50 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

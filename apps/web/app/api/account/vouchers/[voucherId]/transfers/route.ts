import { getOwnerContext } from "@/lib/account/owner";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{12}$/i;
const PRIVATE = { "Cache-Control": "private, no-store" };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ voucherId: string }> },
) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json(
      { error: "Only the account owner can view transfer history." },
      { status: 403, headers: PRIVATE },
    );
  const { voucherId } = await params;
  if (!UUID.test(voucherId))
    return Response.json({ error: "Invalid voucher." }, { status: 400, headers: PRIVATE });

  const { data: voucher, error: voucherError } = await owner.supabase
    .from("vouchers")
    .select("id")
    .eq("account_id", owner.accountId)
    .eq("id", voucherId)
    .maybeSingle();
  if (voucherError)
    return Response.json(
      { error: "Could not check this voucher." },
      { status: 503, headers: PRIVATE },
    );
  if (voucher === null)
    return Response.json({ error: "Voucher not found." }, { status: 404, headers: PRIVATE });

  const { data, error } = await owner.supabase
    .from("voucher_transfer_events")
    .select("id,from_agent_name,to_agent_name,transferred_at")
    .eq("account_id", owner.accountId)
    .eq("voucher_id", voucherId)
    .order("transferred_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1000);
  if (error && isMissingSchemaObject(error))
    return Response.json(
      { error: "Voucher transfer history is not installed yet." },
      { status: 503, headers: PRIVATE },
    );
  if (error)
    return Response.json(
      { error: "Could not load transfer history." },
      { status: 503, headers: PRIVATE },
    );
  return Response.json(
    {
      events: (data ?? []).map((event) => ({
        id: event.id,
        fromName: event.from_agent_name,
        toName: event.to_agent_name,
        transferredAt: event.transferred_at,
      })),
    },
    { headers: PRIVATE },
  );
}

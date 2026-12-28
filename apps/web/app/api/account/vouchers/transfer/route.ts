import { getOwnerContext, record } from "@/lib/account/owner";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json(
      { error: "Only the account owner can transfer vouchers." },
      { status: 403, headers: PRIVATE },
    );

  const body = record(await request.json().catch(() => null));
  const agentId = body?.agentMembershipId;
  const ids = body?.voucherIds;
  if (
    typeof agentId !== "string" ||
    !UUID.test(agentId) ||
    !Array.isArray(ids) ||
    ids.length < 1 ||
    ids.length > 50 ||
    ids.some((id) => typeof id !== "string" || !UUID.test(id))
  )
    return Response.json(
      { error: "Choose an agent and 1–50 vouchers." },
      { status: 400, headers: PRIVATE },
    );
  const voucherIds = ids.map((id: string) => id.toLowerCase());
  if (new Set(voucherIds).size !== voucherIds.length)
    return Response.json(
      { error: "Select each voucher only once." },
      { status: 400, headers: PRIVATE },
    );

  const { data, error } = await owner.supabase.rpc("transfer_unused_vouchers", {
    target_agent_membership_id: agentId,
    target_voucher_ids: voucherIds,
  });
  if (error && isMissingSchemaObject(error))
    return Response.json(
      { error: "Voucher transfer is not installed yet." },
      { status: 503, headers: PRIVATE },
    );
  if (error)
    return Response.json(
      {
        error:
          "Transfer failed. Check that the agent is active and every code is still unused and owner-issued.",
      },
      { status: 409, headers: PRIVATE },
    );
  if (data !== voucherIds.length)
    return Response.json(
      { error: "Transfer could not be confirmed. Refresh the voucher list." },
      { status: 503, headers: PRIVATE },
    );
  return Response.json({ transferred: data }, { headers: PRIVATE });
}

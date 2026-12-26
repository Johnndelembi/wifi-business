import { getMemberContext } from "@/lib/account/member";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE = { "Cache-Control": "private, no-store" };

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ voucherId: string }> },
) {
  const member = await getMemberContext();
  if (member === null)
    return Response.json(
      { error: "Sign in to manage vouchers." },
      { status: 403, headers: PRIVATE },
    );
  const { voucherId } = await params;
  if (!UUID.test(voucherId))
    return Response.json({ error: "Invalid voucher." }, { status: 400, headers: PRIVATE });
  const { data, error } = await member.supabase.rpc("void_unused_voucher", {
    target_voucher_id: voucherId,
  });
  if (error && isMissingSchemaObject(error))
    return Response.json(
      { error: "Voucher deletion is not installed yet." },
      { status: 503, headers: PRIVATE },
    );
  if (error)
    return Response.json(
      { error: "Could not delete this voucher." },
      { status: 503, headers: PRIVATE },
    );
  if (data !== true)
    return Response.json(
      { error: "Only an unused voucher that you can manage may be deleted." },
      { status: 409, headers: PRIVATE },
    );
  return Response.json({ deleted: true }, { headers: PRIVATE });
}

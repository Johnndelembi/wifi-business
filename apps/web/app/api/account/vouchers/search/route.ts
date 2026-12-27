import { getMemberContext } from "@/lib/account/member";
import { integerValue, record, stringValue } from "@/lib/account/owner";
import { voucherDigest } from "@/lib/vouchers/codes";
import { parseVoucherDateFilter } from "@/lib/vouchers/date-filter";
import { voucherInventory } from "@/lib/vouchers/inventory";
/** A voucher code is a credential: keep it in a POST body, never in a URL/access log. */
export async function POST(request: Request) {
  const member = await getMemberContext();
  if (member === null)
    return Response.json({ error: "Sign in to view vouchers." }, { status: 403 });
  const body = record(await request.json().catch(() => null)),
    code = stringValue(body?.code),
    status = stringValue(body?.status) ?? "",
    offset = integerValue(body?.offset) ?? 0;
  const dateFilter = parseVoucherDateFilter(body?.dateType, body?.from, body?.to);
  if (
    code === null ||
    !/^[0-9]{6}$/.test(code) ||
    offset < 0 ||
    offset > 1_000_000 ||
    !["", "unused", "redeeming", "used", "void"].includes(status) ||
    dateFilter === null
  )
    return Response.json({ error: "Check the voucher code and date filters." }, { status: 400 });
  try {
    return Response.json(
      await voucherInventory(member, {
        offset,
        status,
        batchId: null,
        digest: voucherDigest(member.accountId, code),
        dateFilter,
      }),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json({ error: "Could not search vouchers." }, { status: 503 });
  }
}

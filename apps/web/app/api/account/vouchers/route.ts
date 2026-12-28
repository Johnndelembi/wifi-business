import { getMemberContext } from "@/lib/account/member";
import { getOwnerContext, integerValue, record, stringValue } from "@/lib/account/owner";
import { sealCredential } from "@/lib/credentials";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateVoucherCode, voucherDigest } from "@/lib/vouchers/codes";
import { parseVoucherDateFilter } from "@/lib/vouchers/date-filter";
import { voucherInventory } from "@/lib/vouchers/inventory";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRIVATE = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  const member = await getMemberContext();
  if (member === null)
    return Response.json({ error: "Sign in to view vouchers." }, { status: 403 });
  const params = new URL(request.url).searchParams;
  const offset = Number(params.get("offset") ?? 0),
    status = params.get("status") ?? "";
  const batchId = params.get("batchId");
  const dateFilter = parseVoucherDateFilter(
    params.get("dateType"),
    params.get("from"),
    params.get("to"),
  );
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 1_000_000 ||
    !["", "unused", "redeeming", "used", "void"].includes(status) ||
    (batchId !== null && !UUID.test(batchId)) ||
    dateFilter === null
  ) {
    return Response.json({ error: "Invalid voucher filters." }, { status: 400 });
  }
  try {
    const result = await voucherInventory(member, {
      offset,
      status,
      batchId,
      digest: null,
      dateFilter,
    });
    return Response.json(result, { headers: PRIVATE });
  } catch {
    return Response.json(
      {
        error:
          "Could not load vouchers. Check the workspace migration and encryption configuration.",
      },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  const member = await getOwnerContext();
  if (member === null)
    return Response.json({ error: "Only the account owner can create vouchers." }, { status: 403 });
  const body = record(await request.json().catch(() => null));
  const packageId = stringValue(body?.packageId),
    requestId = stringValue(body?.requestId);
  const quantity = integerValue(body?.quantity);
  if (
    packageId === null ||
    requestId === null ||
    !UUID.test(packageId) ||
    !UUID.test(requestId) ||
    quantity === null ||
    quantity < 1 ||
    quantity > 50
  ) {
    return Response.json({ error: "Choose a package and 1–50 vouchers." }, { status: 400 });
  }
  try {
    const admin = createAdminClient();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const codes = new Set<string>();
      while (codes.size < quantity) codes.add(generateVoucherCode());
      const entries = [...codes].map((code) => ({
        digest: voucherDigest(member.accountId, code),
        ciphertext: sealCredential(code),
      }));
      const { data: batchId, error } = await admin.rpc("issue_voucher_batch", {
        target_account_id: member.accountId,
        target_user_id: member.userId,
        target_package_id: packageId,
        target_request_id: requestId,
        target_entries: entries,
      });
      if (error?.code === "23505") continue;
      if (error || batchId === null)
        return Response.json(
          {
            error:
              "Could not generate this batch. Choose an active package and retry shortly with the same request.",
          },
          { status: 409 },
        );
      const result = await voucherInventory(member, {
        offset: 0,
        status: "",
        batchId,
        digest: null,
      });
      return Response.json({ ...result, batchId }, { status: 201, headers: PRIVATE });
    }
    return Response.json(
      { error: "Could not allocate voucher codes. Try again." },
      { status: 503 },
    );
  } catch {
    return Response.json({ error: "Secure voucher storage is not configured." }, { status: 503 });
  }
}

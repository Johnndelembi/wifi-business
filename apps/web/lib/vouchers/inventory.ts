import type { getMemberContext } from "@/lib/account/member";
import { openCredential } from "@/lib/credentials";
import { createAdminClient } from "@/lib/supabase/admin";
import type { VoucherDateFilter } from "./date-filter";

type Member = NonNullable<Awaited<ReturnType<typeof getMemberContext>>>;
export type Voucher = {
  id: string;
  code: string;
  batchId: string;
  packageName: string;
  durationMinutes: number;
  priceTzs: number;
  status: "unused" | "redeeming" | "used" | "void";
  issuedBy: string;
  createdAt: string;
  usedAt: string | null;
  voidedAt: string | null;
  deviceSessionId: string | null;
};

export async function voucherInventory(
  member: Member,
  options: {
    offset: number;
    status: string;
    batchId: string | null;
    digest: string | null;
    dateFilter?: VoucherDateFilter;
  },
) {
  const admin = createAdminClient();
  let query = admin
    .from("vouchers")
    .select("*", { count: "exact" })
    .eq("account_id", member.accountId)
    .order("created_at", { ascending: false })
    .order("id");
  if (member.role === "voucher_agent") query = query.eq("created_by", member.userId);
  if (
    options.status === "unused" ||
    options.status === "redeeming" ||
    options.status === "used" ||
    options.status === "void"
  )
    query = query.eq("status", options.status);
  else if (options.digest === null) query = query.neq("status", "void");
  if (options.batchId !== null) query = query.eq("batch_id", options.batchId);
  if (options.digest !== null) query = query.eq("code_digest", options.digest);
  const dateColumn = options.dateFilter?.dateType === "used" ? "used_at" : "created_at";
  if (options.dateFilter?.from) query = query.gte(dateColumn, options.dateFilter.from);
  if (options.dateFilter?.to) query = query.lt(dateColumn, options.dateFilter.to);
  const { data, error, count } = await query.range(options.offset, options.offset + 49);
  if (error || data === null) throw new Error("Could not load voucher inventory.");
  const ids = [...new Set(data.map((v) => v.created_by))];
  const { data: names } = ids.length
    ? await admin.from("profiles").select("id, full_name").in("id", ids)
    : { data: [] };
  const vouchers: Voucher[] = data.map((v) => ({
    id: v.id,
    code: openCredential(v.code_ciphertext),
    batchId: v.batch_id,
    packageName: v.package_name_snapshot,
    durationMinutes: v.duration_minutes_snapshot,
    priceTzs: v.price_tzs_snapshot,
    status: v.status,
    issuedBy: names?.find((p) => p.id === v.created_by)?.full_name ?? "Account staff",
    createdAt: v.created_at,
    usedAt: v.used_at,
    voidedAt: v.voided_at,
    deviceSessionId: v.device_session_id,
  }));
  return {
    vouchers,
    total: count ?? vouchers.length,
    hasMore: options.offset + vouchers.length < (count ?? 0),
  };
}

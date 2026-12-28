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
  assignedMembershipId: string | null;
  assignedToName: string | null;
  assignedAt: string | null;
  transferable: boolean;
  deletable: boolean;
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
  if (member.role === "voucher_agent")
    query = query.eq("assigned_membership_id", member.membershipId);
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
  const assignmentIds = [
    ...new Set(
      data
        .map((v) => v.assigned_membership_id)
        .filter((id): id is string => typeof id === "string"),
    ),
  ];
  const { data: holders, error: holderError } = assignmentIds.length
    ? await admin
        .from("account_memberships")
        .select("id,user_id")
        .eq("account_id", member.accountId)
        .in("id", assignmentIds)
    : { data: [], error: null };
  if (holderError) throw new Error("Could not load voucher holders.");
  const holderUsers = new Map((holders ?? []).map((holder) => [holder.id, holder.user_id]));
  const ids = [...new Set([...data.map((v) => v.created_by), ...holderUsers.values()])];
  const { data: names } = ids.length
    ? await admin.from("profiles").select("id, full_name").in("id", ids)
    : { data: [] };
  const profileNames = new Map((names ?? []).map((profile) => [profile.id, profile.full_name]));
  const vouchers: Voucher[] = data.map((v) => ({
    id: v.id,
    code: openCredential(v.code_ciphertext),
    batchId: v.batch_id,
    packageName: v.package_name_snapshot,
    durationMinutes: v.duration_minutes_snapshot,
    priceTzs: v.price_tzs_snapshot,
    status: v.status,
    issuedBy: profileNames.get(v.created_by) ?? "Account staff",
    assignedMembershipId: v.assigned_membership_id ?? null,
    assignedToName: v.assigned_membership_id
      ? (profileNames.get(holderUsers.get(v.assigned_membership_id) ?? "") ?? "Voucher agent")
      : null,
    assignedAt: v.assigned_at ?? null,
    transferable:
      member.role === "owner" && v.created_by === member.userId && v.status === "unused",
    deletable: v.status === "unused" && (member.role === "owner" || v.created_by === member.userId),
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

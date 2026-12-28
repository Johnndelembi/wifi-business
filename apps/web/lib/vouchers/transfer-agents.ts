import type { getMemberContext } from "@/lib/account/member";

type Member = NonNullable<Awaited<ReturnType<typeof getMemberContext>>>;

export type TransferAgent = { membershipId: string; name: string; email: string | null };

export async function getVoucherTransferAgents(member: Member): Promise<{
  agents: TransferAgent[];
  error: boolean;
}> {
  if (member.role !== "owner") return { agents: [], error: false };
  const { data, error } = await member.supabase.rpc("list_voucher_agents");
  return {
    agents: (data ?? [])
      .filter((agent) => agent.status === "active")
      .map((agent) => ({
        membershipId: agent.membership_id,
        name: agent.full_name,
        email: agent.email,
      })),
    error: error !== null,
  };
}

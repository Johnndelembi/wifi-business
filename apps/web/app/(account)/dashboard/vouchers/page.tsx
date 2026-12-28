import Link from "next/link";
import { redirect } from "next/navigation";
import { Head } from "@/components/ui/ui";
import { getMemberContext } from "@/lib/account/member";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { parseAgentIncomeMetrics } from "@/lib/vouchers/agent-income";
import type { Voucher } from "@/lib/vouchers/inventory";
import { voucherInventory } from "@/lib/vouchers/inventory";
import { getVoucherTransferAgents } from "@/lib/vouchers/transfer-agents";
import { AgentVoucherIncome } from "./agent-voucher-income";
import { VoucherWorkspace } from "./voucher-workspace";

export default async function VouchersPage() {
  const member = await getMemberContext();
  if (member === null) redirect("/sign-in");
  const [transferAgents, incomeResult] = await Promise.all([
    getVoucherTransferAgents(member),
    member.role === "voucher_agent"
      ? member.supabase.rpc("agent_voucher_income", { target_period: "day" })
      : Promise.resolve(null),
  ]);
  const initialIncome = incomeResult?.error ? null : parseAgentIncomeMetrics(incomeResult?.data);
  const incomeError = incomeResult?.error
    ? isMissingSchemaObject(incomeResult.error)
      ? "Agent income needs the pending database update."
      : "Could not load your voucher income. Try refreshing."
    : initialIncome === null
      ? "Your voucher income is unavailable. Try refreshing."
      : "";
  let rows: Voucher[] = [],
    hasMore = false,
    error = "";
  try {
    const result = await voucherInventory(member, {
      offset: 0,
      status: "",
      batchId: null,
      digest: null,
    });
    rows = result.vouchers;
    hasMore = result.hasMore;
  } catch {
    error =
      "Voucher storage is unavailable. Check the workspace migration and encryption configuration.";
  }
  return (
    <>
      <Head
        title="My vouchers"
        sub={
          member.role === "owner"
            ? "Single-use codes issued by your account."
            : "Vouchers transferred to you appear here."
        }
        actions={
          member.role === "owner" ? (
            <Link className="btn primary" href="/dashboard/vouchers/create">
              Create vouchers
            </Link>
          ) : null
        }
      />
      {member.role === "voucher_agent" ? (
        <AgentVoucherIncome initial={initialIncome} initialError={incomeError} />
      ) : null}
      <VoucherWorkspace
        mode="inventory"
        packages={[]}
        initial={rows}
        initialError={error}
        initialHasMore={hasMore}
        owner={member.role === "owner"}
        agents={transferAgents.agents}
        agentsError={transferAgents.error}
      />
    </>
  );
}

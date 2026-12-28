import Link from "next/link";
import { redirect } from "next/navigation";
import { Head } from "@/components/ui/ui";
import { getMemberContext } from "@/lib/account/member";
import type { Voucher } from "@/lib/vouchers/inventory";
import { voucherInventory } from "@/lib/vouchers/inventory";
import { getVoucherTransferAgents } from "@/lib/vouchers/transfer-agents";
import { VoucherWorkspace } from "./voucher-workspace";

export default async function VouchersPage() {
  const member = await getMemberContext();
  if (member === null) redirect("/sign-in");
  const transferAgents = await getVoucherTransferAgents(member);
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

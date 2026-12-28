import { redirect } from "next/navigation";
import { Head } from "@/components/ui/ui";
import { getMemberContext } from "@/lib/account/member";
import { getVoucherTransferAgents } from "@/lib/vouchers/transfer-agents";
import { VoucherWorkspace } from "../voucher-workspace";

export default async function CreateVouchersPage() {
  const member = await getMemberContext();
  if (member === null) redirect("/sign-in");
  if (member.role !== "owner") redirect("/dashboard/vouchers");
  const [{ data, error }, transferAgents] = await Promise.all([
    member.supabase
      .from("voucher_packages")
      .select("id,name,duration_minutes,price_tzs")
      .eq("account_id", member.accountId)
      .eq("status", "active")
      .order("price_tzs"),
    getVoucherTransferAgents(member),
  ]);
  return (
    <>
      <Head
        title="Create vouchers"
        sub="Choose a package and generate six-digit, single-use access codes."
      />
      <VoucherWorkspace
        mode="create"
        packages={data ?? []}
        initial={[]}
        initialError={error ? "Could not load active packages." : ""}
        initialHasMore={false}
        owner
        agents={transferAgents.agents}
        agentsError={transferAgents.error}
      />
    </>
  );
}

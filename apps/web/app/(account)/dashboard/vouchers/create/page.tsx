import { redirect } from "next/navigation";
import { Head } from "@/components/ui/ui";
import { getMemberContext } from "@/lib/account/member";
import { VoucherWorkspace } from "../voucher-workspace";

export default async function CreateVouchersPage() {
  const member = await getMemberContext();
  if (member === null) redirect("/sign-in");
  const { data, error } = await member.supabase
    .from("voucher_packages")
    .select("id,name,duration_minutes,price_tzs")
    .eq("account_id", member.accountId)
    .eq("status", "active")
    .order("price_tzs");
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
      />
    </>
  );
}

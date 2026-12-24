import { redirect } from "next/navigation";
import { Head, Panel } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { TransactionsManager } from "./transactions-manager";

const PAGE_SIZE = 50;

export default async function TransactionsPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");

  const { data, error } = await owner.supabase
    .from("account_transactions")
    .select(
      "id, account_id, transaction_type, amount_tzs, provider_fee_tzs, status, created_at, description, counterparty, reference",
    )
    .eq("account_id", owner.accountId)
    .order("created_at", { ascending: false })
    .range(0, PAGE_SIZE);
  if (error) {
    return (
      <>
        <Head title="Transactions" sub="Review payments for your account." />
        <Panel title="Could not load transactions">
          <p>Refresh the page and try again.</p>
        </Panel>
      </>
    );
  }
  const rows = data ?? [];
  return (
    <>
      <Head title="Transactions" sub="Review payments for your account." />
      <TransactionsManager
        initialRows={rows.slice(0, PAGE_SIZE)}
        initialHasMore={rows.length > PAGE_SIZE}
      />
    </>
  );
}

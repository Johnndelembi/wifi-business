import { redirect } from "next/navigation";
import { ActivityTable } from "@/components/account/activity-table";
import { Head } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
export default async function GuestsPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");
  const { data, error, count } = await owner.supabase
    .from("account_guest_history")
    .select("*", { count: "exact" })
    .eq("account_id", owner.accountId)
    .order("last_visit_at", { ascending: false })
    .order("device_reference")
    .limit(50);
  return (
    <>
      <Head
        title="Regular guests"
        sub="Visits and payments from controller-confirmed guest connections."
      />
      <ActivityTable
        kind="guests"
        initial={data ?? []}
        initialError={error ? "Could not load guest history." : ""}
        initialHasMore={(count ?? 0) > 50}
      />
    </>
  );
}

import { redirect } from "next/navigation";
import { ActivityTable } from "@/components/account/activity-table";
import { Head } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
export default async function SessionsPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");
  const { data, error, count } = await owner.supabase
    .from("account_device_sessions")
    .select("*", { count: "exact" })
    .eq("account_id", owner.accountId)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(50);
  return (
    <>
      <Head
        title="Connected devices"
        sub="Controller-confirmed access and package expiry for your guests."
      />
      <ActivityTable
        kind="sessions"
        initial={data ?? []}
        initialError={error ? "Could not load device sessions." : ""}
        initialHasMore={(count ?? 0) > 50}
      />
    </>
  );
}

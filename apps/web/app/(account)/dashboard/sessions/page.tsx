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
    .neq("state", "expired")
    .neq("state", "checkout")
    .or(`access_expires_at.is.null,access_expires_at.gt.${new Date().toISOString()}`)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(10);
  return (
    <>
      <Head
        title="Connected devices"
        sub="Current guest sessions and controller status. Checkout and expired sessions stay out of this list."
      />
      <ActivityTable
        kind="sessions"
        initial={data ?? []}
        initialError={error ? "Could not load device sessions." : ""}
        initialHasMore={(count ?? 0) > 10}
        initialTotal={count ?? 0}
      />
    </>
  );
}

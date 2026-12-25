import { redirect } from "next/navigation";
import { DeviceBindings } from "@/components/account/device-bindings";
import { Head } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
export default async function BindingsPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");
  const [bindings, packages, aps] = await Promise.all([
    owner.supabase
      .from("account_device_bindings")
      .select("*")
      .eq("account_id", owner.accountId)
      .order("created_at", { ascending: false })
      .limit(200),
    owner.supabase
      .from("voucher_packages")
      .select("id,name,duration_minutes,price_tzs")
      .eq("account_id", owner.accountId)
      .eq("status", "active")
      .order("price_tzs"),
    owner.supabase
      .from("access_points")
      .select("id,name,ssid_name")
      .is("removed_at", null)
      .eq("account_id", owner.accountId)
      .eq("status", "connected")
      .not("adoption_confirmed_at", "is", null)
      .not("portal_applied_at", "is", null),
  ]);
  return (
    <>
      <Head
        title="Device binding"
        sub="Assign a package to a specific device on one of your access points."
      />
      <DeviceBindings
        initial={bindings.data ?? []}
        packages={packages.data ?? []}
        accessPoints={aps.data ?? []}
        initialError={
          bindings.error || packages.error || aps.error
            ? "Could not load binding data. Check the database migration and refresh."
            : ""
        }
      />
    </>
  );
}

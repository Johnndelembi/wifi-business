import { redirect } from "next/navigation";
import { Head, Panel } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { PackageManager } from "./package-manager";

export default async function PackagesPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");

  const { data, error } = await owner.supabase
    .from("voucher_packages")
    .select(
      "id, account_id, name, price_tzs, duration_minutes, device_limit, speed_limit_mbps, data_limit_mb, status, created_at, updated_at",
    )
    .eq("account_id", owner.accountId)
    .order("created_at", { ascending: false });

  return (
    <>
      <Head
        title="Voucher packages"
        sub="Set the price, access time and device limit guests get when they pay."
        actions={
          <a className="btn primary" href="#create-package">
            Add package
          </a>
        }
      />
      {error ? (
        <Panel title="Could not load packages">
          <p>
            {isMissingSchemaObject(error)
              ? "Package storage is not installed yet. Apply the owner workspace migration before adding packages."
              : "Saved packages could not be loaded. Try refreshing this page."}
          </p>
        </Panel>
      ) : null}
      <PackageManager initialPackages={data ?? []} listError={error !== null} />
      <p className="note">
        Changing a package affects new purchases. Existing payments keep the price and access time
        they were created with.
      </p>
    </>
  );
}

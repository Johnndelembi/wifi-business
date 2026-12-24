import { redirect } from "next/navigation";
import { Head, Panel } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { guestPortalUrl } from "@/lib/network/portal-address.mjs";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { PortalEditor } from "./portal-editor";

export default async function PortalPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");

  const [settingsResult, packagesResult, accountResult] = await Promise.all([
    owner.supabase
      .from("portal_settings")
      .select("*")
      .eq("account_id", owner.accountId)
      .maybeSingle(),
    owner.supabase
      .from("voucher_packages")
      .select(
        "id, account_id, name, price_tzs, duration_minutes, device_limit, speed_limit_mbps, data_limit_mb, status, created_at, updated_at",
      )
      .eq("account_id", owner.accountId)
      .eq("status", "active")
      .order("price_tzs", { ascending: true }),
    owner.supabase.from("accounts").select("public_portal_id").eq("id", owner.accountId).single(),
  ]);
  if (settingsResult.error || settingsResult.data === null || accountResult.data === null) {
    const schemaMissing =
      isMissingSchemaObject(settingsResult.error) ||
      isMissingSchemaObject(packagesResult.error) ||
      isMissingSchemaObject(accountResult.error);
    return (
      <>
        <Head
          title="Captive portal"
          sub="Edit the guest page people see after joining your WiFi."
        />
        <Panel title="Could not load portal settings">
          <p>
            {schemaMissing
              ? "Portal settings are not installed yet. Apply the owner workspace migration before editing the guest page."
              : "Refresh the page and try again."}
          </p>
        </Panel>
      </>
    );
  }
  const publicUrl = guestPortalUrl(accountResult.data.public_portal_id);

  return (
    <>
      <Head title="Captive portal" sub="Edit the guest page people see after joining your WiFi." />
      {packagesResult.error ? (
        <Panel title="Could not load packages">
          <p>Refresh the page and try again.</p>
        </Panel>
      ) : null}
      <PortalEditor
        initialSettings={settingsResult.data}
        packages={packagesResult.data ?? []}
        publicUrl={publicUrl}
      />
    </>
  );
}

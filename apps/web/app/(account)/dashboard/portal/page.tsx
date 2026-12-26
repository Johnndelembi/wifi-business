import { redirect } from "next/navigation";
import { Head, Panel } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { guestPortalUrl } from "@/lib/network/portal-address.mjs";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { PortalWorkspace } from "./portal-workspace";

export default async function PortalPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");

  const [settingsResult, packagesResult, accountResult, freeTimeResult] = await Promise.all([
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
    owner.supabase
      .from("free_time_settings")
      .select(
        "enabled,duration_minutes,audience,repeat_days,offer_eyebrow,offer_title,offer_description,claim_button_label,dismiss_button_label",
      )
      .eq("account_id", owner.accountId)
      .maybeSingle(),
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
      <PortalWorkspace
        initialSettings={settingsResult.data}
        initialFreeTime={freeTimeResult.data}
        freeTimeInstalled={freeTimeResult.error === null}
        packages={packagesResult.data ?? []}
        publicUrl={publicUrl}
      />
    </>
  );
}

import { redirect } from "next/navigation";
import { Head, Panel } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { ACCESS_POINT_FIELDS } from "@/lib/network/access-point-fields";
import { controllerDeviceHost } from "@/lib/network/portal-address.mjs";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { AccessPointManager } from "./access-point-manager";

export default async function AccessPointsPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");

  const { data, error } = await owner.supabase
    .from("access_points")
    .select(ACCESS_POINT_FIELDS)
    .is("removed_at", null)
    .eq("account_id", owner.accountId)
    .order("created_at", { ascending: false });

  return (
    <>
      <Head
        title="Access points"
        sub="Register your Omada EAP110 using its serial number and optional sticker MAC."
        actions={
          <a className="btn primary" href="#add-access-point">
            Add access point
          </a>
        }
      />
      {error ? (
        <Panel title="Could not load access points">
          <p>
            {isMissingSchemaObject(error)
              ? "Access-point storage is not installed yet. Apply the owner workspace migration before adding an AP."
              : "Saved access points could not be loaded. Try refreshing this page."}
          </p>
        </Panel>
      ) : null}
      <AccessPointManager
        initialAccessPoints={data ?? []}
        listError={error !== null}
        controllerHost={controllerDeviceHost()}
      />
      <Panel className="wide" title="How AP setup works">
        <p className="muted">
          Register the sticker details, then open Connect access point to copy the controller
          address into your AP. Use the AP’s admin login to confirm adoption. HashiNet verifies the
          controller’s result before configuring guest WiFi or reporting the AP connected.
        </p>
      </Panel>
    </>
  );
}

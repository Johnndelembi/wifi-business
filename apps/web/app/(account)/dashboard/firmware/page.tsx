import { redirect } from "next/navigation";
import { Head } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { FirmwareManager } from "./firmware-manager";
export default async function FirmwarePage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");
  const { data, error } = await owner.supabase
    .from("access_points")
    .select(
      "id,name,model,hardware_version,region,firmware_version,latest_firmware_version,firmware_checked_at,firmware_release_notes,firmware_upgrade_target,status",
    )
    .is("removed_at", null)
    .eq("account_id", owner.accountId)
    .order("created_at");
  return (
    <>
      <Head title="Firmware" sub="Compatible updates from Omada, matched to each managed AP." />
      <FirmwareManager initial={data ?? []} initialError={error !== null} />
    </>
  );
}

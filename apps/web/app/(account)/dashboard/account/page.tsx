import { redirect } from "next/navigation";
import { Head } from "@/components/ui/ui";
import { getOwnerContext } from "@/lib/account/owner";
import { AccountProfile } from "./account-profile";
export default async function AccountPage() {
  const owner = await getOwnerContext();
  if (owner === null) redirect("/dashboard/vouchers");
  const { data } = await owner.supabase
    .from("profiles")
    .select("full_name,email")
    .eq("id", owner.userId)
    .single();
  return (
    <>
      <Head title="Account" sub="Your business profile and sign-in methods." />
      <AccountProfile
        name={data?.full_name ?? ""}
        business={owner.account.name}
        email={data?.email ?? null}
      />
    </>
  );
}

import { redirect } from "next/navigation";
import { Head } from "@/components/ui/ui";
import { createClient } from "@/lib/supabase/server";
import { PasskeySettings } from "./passkey-settings";

export default async function SecurityPage() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (auth.user === null) redirect("/sign-in");
  const { data: membership } = await supabase
    .from("account_memberships")
    .select("role, status")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (membership?.role !== "owner" || membership.status !== "active") {
    redirect("/dashboard/vouchers");
  }

  return (
    <>
      <Head title="Security" sub="Sign in with a password or a passkey on this account." />
      <PasskeySettings />
    </>
  );
}

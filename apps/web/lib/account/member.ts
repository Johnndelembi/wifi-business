import { createClient } from "@/lib/supabase/server";

export async function getMemberContext() {
  const supabase = await createClient();
  const { data: auth, error } = await supabase.auth.getUser();
  if (error || auth.user === null) return null;
  const { data: membership, error: membershipError } = await supabase
    .from("account_memberships")
    .select("id, account_id, role, status")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (membershipError || membership === null || membership.status !== "active") return null;
  const { data: account } = await supabase
    .from("accounts")
    .select("id, name, status, public_portal_id")
    .eq("id", membership.account_id)
    .maybeSingle();
  if (account === null || account.status !== "active") return null;
  return {
    supabase,
    accountId: account.id,
    userId: auth.user.id,
    membershipId: membership.id,
    role: membership.role,
    account,
  };
}

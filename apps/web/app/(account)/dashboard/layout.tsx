import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/ui/ui";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "./sign-out";
import { WorkspaceShell } from "./workspace-shell";

export default async function AccountDashboardLayout({ children }: { children: ReactNode }) {
  const supabase = await createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || auth.user === null) redirect("/sign-in?next=%2Fdashboard");

  const { data: membership } = await supabase
    .from("account_memberships")
    .select("account_id, role, status")
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (membership === null || membership.status !== "active") {
    return (
      <main className="account-console">
        <section className="panel account-message">
          <h1>This login has no active HashiNet account</h1>
          <p>
            Ask the account owner to add you as a voucher agent, or sign in with another account.
          </p>
          <SignOutButton />
        </section>
      </main>
    );
  }

  const [{ data: account }, { data: profile }] = await Promise.all([
    supabase.from("accounts").select("name").eq("id", membership.account_id).single(),
    supabase.from("profiles").select("full_name").eq("id", auth.user.id).single(),
  ]);
  if (account === null || profile === null) redirect("/sign-in");

  const owner = membership.role === "owner";
  return (
    <ToastProvider>
      <div className="account-console">
        <WorkspaceShell accountName={account.name} personName={profile.full_name} owner={owner}>
          {children}
        </WorkspaceShell>
      </div>
    </ToastProvider>
  );
}

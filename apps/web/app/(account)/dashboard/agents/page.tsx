import { redirect } from "next/navigation";
import { Head, Panel } from "@/components/ui/ui";
import { isMissingSchemaObject } from "@/lib/supabase/schema-errors";
import { createClient } from "@/lib/supabase/server";
import { AgentManagement } from "./agent-management";

export default async function AgentsPage() {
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

  const { data: agents, error } = await supabase.rpc("list_voucher_agents");
  return (
    <>
      <Head
        title="Voucher agents"
        sub="Add people who sell vouchers. Each agent sees only their own voucher sales."
        actions={
          <a className="btn primary" href="#add-voucher-agent">
            Add agent
          </a>
        }
      />
      {error ? (
        <Panel title="Could not load voucher agents">
          <p>
            {isMissingSchemaObject(error)
              ? "Agent management is not available in the account database yet. Finish database setup before adding an agent."
              : "Saved agents could not be loaded. Try refreshing this page."}
          </p>
        </Panel>
      ) : null}
      <AgentManagement agents={agents ?? []} listError={error !== null} />
    </>
  );
}

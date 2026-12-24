import { getOwnerContext, record } from "@/lib/account/owner";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ membershipId: string }> },
) {
  const owner = await getOwnerContext(),
    { membershipId } = await context.params;
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  if (!UUID.test(membershipId))
    return Response.json({ error: "Agent not found." }, { status: 404 });
  const body = record(await request.json().catch(() => null));
  if (body?.action === "set_access" && typeof body.active === "boolean") {
    const { error } = await owner.supabase.rpc("set_voucher_agent_access", {
      target_membership_id: membershipId,
      target_active: body.active,
    });
    if (error)
      return Response.json({ error: "Could not update this agent's access." }, { status: 404 });
    return Response.json({ saved: true });
  }
  if (body?.action === "reset_password") {
    const password = typeof body.password === "string" ? body.password : null;
    if (password === null || password.length < 8 || password.length > 128)
      return Response.json(
        { error: "Use a password between 8 and 128 characters." },
        { status: 400 },
      );
    const { data: target } = await owner.supabase
      .from("account_memberships")
      .select("user_id")
      .eq("id", membershipId)
      .eq("account_id", owner.accountId)
      .eq("role", "voucher_agent")
      .maybeSingle();
    if (target === null) return Response.json({ error: "Agent not found." }, { status: 404 });
    try {
      const { error } = await createAdminClient().auth.admin.updateUserById(target.user_id, {
        password,
      });
      if (error)
        return Response.json({ error: "Could not reset the agent password." }, { status: 400 });
      return Response.json({ saved: true });
    } catch {
      return Response.json({ error: "Agent management is not configured." }, { status: 503 });
    }
  }
  return Response.json({ error: "Choose an agent action." }, { status: 400 });
}

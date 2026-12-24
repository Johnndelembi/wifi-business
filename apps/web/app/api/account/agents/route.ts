import { randomUUID } from "node:crypto";
import { getOwnerContext } from "@/lib/account/owner";
import { createAdminClient } from "@/lib/supabase/admin";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" ? value.trim() : null;
}

export async function POST(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null) {
    return Response.json({ error: "Sign in as the active account owner." }, { status: 403 });
  }
  const supabase = owner.supabase;

  const payload = record(await request.json().catch(() => null));
  const name = text(payload?.name);
  const email = text(payload?.email)?.toLowerCase() ?? null;
  const password = text(payload?.password);
  if (
    name === null ||
    name.length < 2 ||
    name.length > 120 ||
    email === null ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password === null ||
    password.length < 8 ||
    password.length > 128
  ) {
    return Response.json(
      {
        error: "Enter the agent’s name, email and a password of at least 8 characters.",
      },
      { status: 400 },
    );
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return Response.json(
      { error: "Agent login setup is not configured on the server." },
      { status: 503 },
    );
  }

  const userId = randomUUID();
  const reserved = await admin.from("agent_identity_reservations").insert({
    user_id: userId,
    account_id: owner.accountId,
    created_by: owner.userId,
    email,
  });
  if (reserved.error)
    return Response.json(
      { error: "Agent setup is unavailable. Apply the email-agent provisioning migration." },
      { status: 503 },
    );
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    id: userId,
    email,
    password,
    email_confirm: true,
    user_metadata: { name },
  });
  if (createError || created.user === null) {
    await admin
      .from("agent_identity_reservations")
      .delete()
      .eq("user_id", userId)
      .eq("account_id", owner.accountId);
    return Response.json(
      { error: "Could not create this agent. Check whether the email is already in use." },
      { status: 409 },
    );
  }

  const { data: membership, error: membershipError } = await supabase
    .from("account_memberships")
    .select("id,role")
    .eq("user_id", created.user.id)
    .eq("account_id", owner.accountId)
    .maybeSingle();
  if (membershipError || membership === null || membership.role !== "voucher_agent") {
    return Response.json(
      {
        error:
          "The login was created, but its agent membership could not be confirmed. Refresh the agent list.",
      },
      { status: 503 },
    );
  }
  await admin
    .from("agent_identity_reservations")
    .delete()
    .eq("user_id", userId)
    .eq("account_id", owner.accountId);
  return Response.json({ membershipId: membership.id }, { status: 201 });
}

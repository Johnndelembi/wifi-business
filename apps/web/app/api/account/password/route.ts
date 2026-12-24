import { createClient } from "@supabase/supabase-js";
import { getOwnerContext, record } from "@/lib/account/owner";
import { supabasePublicEnvironment } from "@/lib/supabase/env";
export async function POST(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const body = record(await request.json().catch(() => null)),
    current = typeof body?.currentPassword === "string" ? body.currentPassword : null,
    next = typeof body?.newPassword === "string" ? body.newPassword : null;
  if (
    current === null ||
    current.length < 1 ||
    current.length > 128 ||
    next === null ||
    next.length < 8 ||
    next.length > 128
  )
    return Response.json(
      { error: "Enter your current password and a new password of 8–128 characters." },
      { status: 400 },
    );
  const { data: profile } = await owner.supabase
    .from("profiles")
    .select("email")
    .eq("id", owner.userId)
    .single();
  if (profile?.email === null || profile === null)
    return Response.json(
      { error: "Email sign-in is required to change this password." },
      { status: 400 },
    );
  const { url, publishableKey } = supabasePublicEnvironment();
  const auth = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const verified = await auth.auth.signInWithPassword({ email: profile.email, password: current });
  if (verified.error || verified.data.user?.id !== owner.userId)
    return Response.json({ error: "The current password could not be verified." }, { status: 400 });
  const { error } = await auth.auth.updateUser({ password: next });
  if (error)
    return Response.json(
      { error: "Could not change the password. Check the new password and try again." },
      { status: 400 },
    );
  return Response.json({ saved: true });
}

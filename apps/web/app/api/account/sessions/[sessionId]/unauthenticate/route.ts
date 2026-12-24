import { after } from "next/server";
import { getOwnerContext } from "@/lib/account/owner";
import { revokeGuestSession } from "@/lib/network/revoke-guest";

export const maxDuration = 120;
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const { sessionId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId))
    return Response.json({ error: "Invalid device session." }, { status: 400 });
  const { data, error } = await owner.supabase.rpc("request_guest_revocation", {
    target_device_session_id: sessionId,
  });
  if (error || data !== true)
    return Response.json(
      {
        error:
          "Could not stop this session. Select the device’s latest active session and try again.",
      },
      { status: 409 },
    );
  after(async () => {
    await revokeGuestSession(sessionId);
  });
  return Response.json(
    { status: "revocation_pending" },
    { status: 202, headers: { "Cache-Control": "private, no-store" } },
  );
}

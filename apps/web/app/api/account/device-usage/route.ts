import { getOwnerContext } from "@/lib/account/owner";
import { readDeviceUsage, validDeviceSessionId } from "@/lib/account/device-usage-response";

export async function GET(request: Request) {
  const owner = await getOwnerContext();
  if (owner === null)
    return Response.json({ error: "Sign in as the account owner." }, { status: 403 });
  const sessionId = new URL(request.url).searchParams.get("sessionId");
  if (!validDeviceSessionId(sessionId))
    return Response.json({ error: "Invalid device session." }, { status: 400 });
  return readDeviceUsage(owner, sessionId);
}

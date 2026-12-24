import { timingSafeEqual } from "node:crypto";
import { resumeGuestAuthorizations } from "@/lib/network/authorize-guest";
import {
  queueControllerObservations,
  queuePortalReconciliations,
  resumeNetworkOperations,
} from "@/lib/network/operations";
import { resumeGuestRevocations } from "@/lib/network/revoke-guest";
export const maxDuration = 300;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const header = request.headers.get("Authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`),
    actual = Buffer.from(header);
  if (secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return Response.json({ error: "Not authorized." }, { status: 401 });
  await resumeGuestRevocations();
  await queuePortalReconciliations();
  await queueControllerObservations();
  await resumeNetworkOperations();
  await resumeGuestAuthorizations();
  return Response.json({ processed: true });
}

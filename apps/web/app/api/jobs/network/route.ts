import { timingSafeEqual } from "node:crypto";
import { resumeGuestAuthorizations } from "@/lib/network/authorize-guest";
import {
  queueControllerObservations,
  queuePortalReconciliations,
  resumeNetworkOperations,
} from "@/lib/network/operations";
import { resolvePortalOrigin } from "@/lib/network/portal-address.mjs";
import { resumeGuestRevocations } from "@/lib/network/revoke-guest";
import { schedulerProof, schedulerProofAllowed } from "@/lib/network/scheduler-proof";
export const maxDuration = 300;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const challenge = request.headers.get("X-Hashinet-Scheduler-Challenge");
  if (challenge !== null) {
    let proof: string | null = null;
    try {
      const origin = resolvePortalOrigin();
      if (schedulerProofAllowed(origin, process.env.VERCEL_ENV, process.env.SCHEDULER_PROOF_ORIGIN))
        proof = schedulerProof(challenge, secret, origin);
    } catch {
      // An unconfigured public origin must never produce a proof.
    }
    return Response.json(proof ? { proof } : { error: "Not authorized." }, {
      status: proof ? 200 : 401,
      headers: { "Cache-Control": "no-store" },
    });
  }
  const header = request.headers.get("Authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`),
    actual = Buffer.from(header);
  if (secret.length < 32 || actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return Response.json(
      { error: "Not authorized." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  await resumeGuestRevocations();
  await queuePortalReconciliations();
  await queueControllerObservations();
  await resumeNetworkOperations();
  await resumeGuestAuthorizations();
  return Response.json({ processed: true }, { headers: { "Cache-Control": "no-store" } });
}

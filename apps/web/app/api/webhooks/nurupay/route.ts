import { after } from "next/server";
import { authorizeGuestSession } from "@/lib/network/authorize-guest";
import { NuruPayClient } from "@/lib/payments/nurupay";
import { receiveNuruPayWebhook } from "@/lib/payments/nurupay-webhook";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

export function GET() {
  return Response.json(
    {
      service: "HashiNet",
      endpoint: "/api/webhooks/nurupay",
      method: "POST",
      events: ["collection.succeeded", "collection.failed", "collection.expired"],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  let payments: NuruPayClient;
  let admin: ReturnType<typeof createAdminClient>;
  try {
    payments = new NuruPayClient();
    admin = createAdminClient();
  } catch {
    return Response.json({ error: "Webhook handling is not configured." }, { status: 503 });
  }

  return receiveNuruPayWebhook(request, {
    payments,
    async findPayment(paymentId, signal) {
      const { data, error } = await admin
        .from("payments")
        .select("id, device_session_id")
        .eq("id", paymentId)
        .abortSignal(signal)
        .maybeSingle();
      if (error) throw new Error("Could not find webhook payment.");
      return data === null ? null : { id: data.id, deviceSessionId: data.device_session_id };
    },
    async applyEvent(input, signal) {
      const { data, error } = await admin.rpc("apply_nurupay_webhook", input).abortSignal(signal);
      if (error || data !== true) throw new Error("Could not persist webhook.");
    },
    scheduleAuthorization(deviceSessionId) {
      // The database already contains the pending entitlement. Guest status polling can
      // retry it if this attempt fails; payment proof never depends on the controller.
      after(async () => {
        await authorizeGuestSession(deviceSessionId);
      });
    },
  });
}

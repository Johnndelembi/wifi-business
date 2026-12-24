import type { Database } from "../supabase/database.types";
import type { NuruPayClient } from "./nurupay";

const MAX_BODY_BYTES = 65_536;
const STORAGE_TIMEOUT_MS = 6_000;
const PAYMENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type WebhookArguments = Database["public"]["Functions"]["apply_nurupay_webhook"]["Args"];

type Services = {
  payments: Pick<NuruPayClient, "verifyWebhook">;
  findPayment: (
    paymentId: string,
    signal: AbortSignal,
  ) => Promise<{ id: string; deviceSessionId: string | null } | null>;
  applyEvent: (input: WebhookArguments, signal: AbortSignal) => Promise<void>;
  scheduleAuthorization: (deviceSessionId: string) => void;
};

async function readBody(request: Request): Promise<Uint8Array | null> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) return null;
  if (request.body === null) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.byteLength;
      if (length > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** Authenticate, persist, and acknowledge before any controller work. */
export async function receiveNuruPayWebhook(request: Request, services: Services) {
  let rawBody: Uint8Array | null;
  try {
    rawBody = await readBody(request);
  } catch {
    return Response.json({ error: "Could not read webhook." }, { status: 400 });
  }
  if (rawBody === null) {
    return Response.json({ error: "Webhook is too large." }, { status: 413 });
  }
  const event = services.payments.verifyWebhook(rawBody, request.headers.get("NuruPay-Signature"));
  if (event === null) return Response.json({ error: "Invalid webhook." }, { status: 401 });
  if (event.kind === "ignored" || event.paymentId === null || !PAYMENT_ID.test(event.paymentId)) {
    return Response.json({ received: true, ignored: true });
  }
  const collection = event.collection;
  if (
    collection.reference === null ||
    collection.fee === null ||
    collection.currency !== "TZS" ||
    collection.amount < 100 ||
    collection.amount > 5_000_000 ||
    collection.fee < 0 ||
    collection.fee > collection.amount
  ) {
    return Response.json({ error: "Invalid collection details." }, { status: 400 });
  }

  // Leave time for the HTTP response within NuruPay's ten-second delivery window.
  const signal = AbortSignal.timeout(STORAGE_TIMEOUT_MS);
  let payment: Awaited<ReturnType<Services["findPayment"]>>;
  try {
    payment = await services.findPayment(event.paymentId, signal);
    if (payment === null) return Response.json({ received: true, ignored: true });
    await services.applyEvent(
      {
        target_event_id: event.eventId,
        target_event_type: event.eventType,
        target_payment_id: payment.id,
        target_collection_id: collection.id,
        target_reference: collection.reference,
        target_amount_tzs: collection.amount,
        target_provider_fee_tzs: collection.fee,
        target_currency: collection.currency,
        target_provider_mode: event.mode,
        target_failure_code: collection.failureCode,
      },
      signal,
    );
  } catch {
    // A non-2xx asks NuruPay to retry; never acknowledge failed persistence.
    return Response.json({ error: "Webhook storage is temporarily unavailable." }, { status: 503 });
  }
  if (event.eventType === "collection.succeeded" && payment.deviceSessionId !== null) {
    services.scheduleAuthorization(payment.deviceSessionId);
  }
  return Response.json({ received: true });
}

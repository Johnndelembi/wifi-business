import { createHmac, timingSafeEqual } from "node:crypto";

const API_URL = "https://api.nurupay.io";
const SIGNATURE_MAX_AGE_SECONDS = 300;
const COLLECTION_EXPIRY_MS = 5 * 60_000;

export type NuruPayCollection = {
  id: string;
  status: "created" | "pending" | "succeeded" | "failed" | "expired";
  amount: number;
  fee: number | null;
  currency: string | null;
  reference: string | null;
  orderId: string | null;
  mode: "test" | "live" | null;
  failureCode: string | null;
  failureMessage: string | null;
};

export type NuruPayWebhook =
  | {
      kind: "collection";
      eventId: string;
      eventType: "collection.succeeded" | "collection.failed" | "collection.expired";
      mode: "test" | "live";
      paymentId: string | null;
      collection: NuruPayCollection;
    }
  | {
      kind: "ignored";
      eventId: string;
      eventType: string;
      mode: "test" | "live";
    };

function object(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function string(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function integer(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

function collection(value: unknown): NuruPayCollection | null {
  const record = object(value);
  const id = string(record?.id);
  const status = string(record?.status);
  const amount = integer(record?.amount);
  const mode = string(record?.mode);
  if (
    id === null ||
    amount === null ||
    (status !== "created" &&
      status !== "pending" &&
      status !== "succeeded" &&
      status !== "failed" &&
      status !== "expired")
  )
    return null;
  return {
    id,
    status,
    amount,
    fee: integer(record?.fee),
    currency: string(record?.currency),
    reference: string(record?.reference),
    orderId: string(record?.order_id),
    mode: mode === "test" || mode === "live" ? mode : null,
    failureCode: string(record?.failure_code),
    failureMessage: string(record?.failure_message),
  };
}

/** Server-only NuruPay client. Every HashiNet account uses this shared merchant key. */
export class NuruPayClient {
  private readonly apiKey: string;
  private readonly webhookSecret: string;

  constructor(
    apiKey = process.env.NURUPAY_API_KEY,
    webhookSecret = process.env.NURUPAY_WEBHOOK_SECRET,
  ) {
    if (!apiKey || !webhookSecret) {
      throw new Error("NuruPay server credentials are not configured.");
    }
    if (!apiKey.startsWith("np_test_sk_") && !apiKey.startsWith("np_live_sk_")) {
      throw new Error("NuruPay API key mode is invalid.");
    }
    if (process.env.VERCEL_ENV === "preview" && !apiKey.startsWith("np_test_sk_")) {
      throw new Error("Only NuruPay test credentials are allowed in preview deployments.");
    }
    this.apiKey = apiKey;
    this.webhookSecret = webhookSecret;
  }

  mode() {
    return this.apiKey.startsWith("np_live_sk_") ? "live" : "test";
  }

  async createCollection(input: {
    amount: number;
    phone: string;
    reference: string;
    idempotencyKey: string;
    description?: string;
    orderId: string;
  }): Promise<{ collectionId: string; expiresAt: Date }> {
    if (!Number.isInteger(input.amount) || input.amount < 100 || input.amount > 5_000_000) {
      throw new RangeError("NuruPay collections must be between TZS 100 and TZS 5,000,000.");
    }

    const response = await fetch(`${API_URL}/v1/collections`, {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey,
      },
      body: JSON.stringify({
        amount: input.amount,
        phone: input.phone,
        reference: input.reference,
        description: input.description ?? "HashiNet WiFi voucher",
        order_id: input.orderId,
      }),
    });
    const payload = object(await response.json().catch(() => null));
    const created = collection(payload);
    if (
      response.status !== 202 ||
      created === null ||
      created.status !== "created" ||
      created.amount !== input.amount ||
      created.currency !== "TZS" ||
      created.reference !== input.reference ||
      created.orderId !== input.orderId ||
      created.mode !== this.mode() ||
      created.fee === null
    ) {
      throw new Error(`NuruPay refused the collection (HTTP ${response.status}).`);
    }
    return { collectionId: created.id, expiresAt: new Date(Date.now() + COLLECTION_EXPIRY_MS) };
  }

  async getCollection(id: string): Promise<NuruPayCollection | null> {
    const response = await fetch(`${API_URL}/v1/collections/${encodeURIComponent(id)}`, {
      signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${this.apiKey}` },
    }).catch(() => null);
    if (response === null || !response.ok) return null;
    return collection(await response.json().catch(() => null));
  }

  verifyWebhook(
    rawBody: Uint8Array,
    header: string | null,
    nowSeconds = Math.floor(Date.now() / 1000),
  ): NuruPayWebhook | null {
    if (header === null) return null;
    const parts = new Map<string, string>();
    for (const part of header.split(",")) {
      const separator = part.indexOf("=");
      if (separator > 0)
        parts.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
    }
    const timestamp = parts.get("t") ?? null;
    const signature = parts.get("v1") ?? null;
    if (
      timestamp === null ||
      !/^\d+$/.test(timestamp) ||
      signature === null ||
      !/^[0-9a-f]{64}$/i.test(signature) ||
      Math.abs(nowSeconds - Number(timestamp)) > SIGNATURE_MAX_AGE_SECONDS
    )
      return null;

    const expected = createHmac("sha256", this.webhookSecret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest();
    const actual = Buffer.from(signature, "hex");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

    let event: Record<string, unknown> | null = null;
    try {
      event = object(JSON.parse(Buffer.from(rawBody).toString("utf8")) as unknown);
    } catch {
      return null;
    }
    const eventId = string(event?.id);
    const eventType = string(event?.type);
    const mode = string(event?.mode);
    const payload = object(event?.data);
    if (
      eventId === null ||
      eventType === null ||
      (mode !== "test" && mode !== "live") ||
      mode !== this.mode()
    )
      return null;
    if (
      eventType !== "collection.succeeded" &&
      eventType !== "collection.failed" &&
      eventType !== "collection.expired"
    )
      return { kind: "ignored", eventId, eventType, mode };
    const parsedCollection = collection(payload);
    if (
      parsedCollection === null ||
      parsedCollection.status !== eventType.slice("collection.".length) ||
      parsedCollection.fee === null ||
      parsedCollection.currency === null ||
      parsedCollection.reference === null ||
      (parsedCollection.mode !== null && parsedCollection.mode !== mode)
    )
      return null;
    return {
      kind: "collection",
      eventId,
      eventType,
      mode,
      paymentId: parsedCollection.orderId ?? string(object(payload?.metadata)?.payment_id),
      collection: parsedCollection,
    };
  }
}

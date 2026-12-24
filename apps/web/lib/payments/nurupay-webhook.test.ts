import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { NuruPayClient } from "./nurupay.ts";
import { receiveNuruPayWebhook } from "./nurupay-webhook.ts";

const SECRET = "whsec_invented_offline_test_secret";
const PAYMENT_ID = "123e4567-e89b-42d3-a456-426614174000";
const SESSION_ID = "123e4567-e89b-42d3-a456-426614174001";
const client = new NuruPayClient("np_test_sk_offline_fixture", SECRET);
type Services = Parameters<typeof receiveNuruPayWebhook>[1];
type Application = Parameters<Services["applyEvent"]>[0];

function payload(status = "succeeded") {
  return {
    id: `evt_offline_${status}`,
    type: `collection.${status}`,
    created_at: "2026-12-22T00:00:00Z",
    mode: "test",
    data: {
      id: "col_offline_fixture",
      object: "collection",
      status,
      amount: 1000,
      fee: 25,
      currency: "TZS",
      reference: "hn-offline-fixture",
      order_id: PAYMENT_ID,
      failure_code: status === "failed" ? "insufficient_funds" : null,
    },
  };
}

function signature(body: string, timestamp = Math.floor(Date.now() / 1000)) {
  const digest = createHmac("sha256", SECRET).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${digest}`;
}

function request(body: string, header: string | null = signature(body)) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (header !== null) headers.set("NuruPay-Signature", header);
  return new Request("https://hashinet.example/api/webhooks/nurupay", {
    method: "POST",
    headers,
    body,
  });
}

function harness() {
  const applied: Application[] = [];
  const scheduled: string[] = [];
  const services: Services = {
    payments: client,
    async findPayment(id) {
      return id === PAYMENT_ID ? { id, deviceSessionId: SESSION_ID } : null;
    },
    async applyEvent(input) {
      applied.push(input);
    },
    scheduleAuthorization(id) {
      scheduled.push(id);
    },
  };
  return { services, applied, scheduled };
}

for (const status of ["succeeded", "failed", "expired"]) {
  test(`accepts collection.${status} and persists its exact event ID`, async () => {
    const { services, applied, scheduled } = harness();
    const event = payload(status);
    const response = await receiveNuruPayWebhook(request(JSON.stringify(event)), services);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { received: true });
    assert.equal(applied.length, 1);
    assert.equal(applied[0]?.target_event_id, event.id);
    assert.equal(applied[0]?.target_event_type, event.type);
    assert.equal(applied[0]?.target_payment_id, PAYMENT_ID);
    assert.equal(applied[0]?.target_provider_mode, "test");
    assert.equal(applied[0]?.target_provider_fee_tzs, 25);
    assert.deepEqual(scheduled, status === "succeeded" ? [SESSION_ID] : []);
  });
}

test("verifies the original bytes, including whitespace and UTF-8", () => {
  const body = JSON.stringify({ ...payload(), description: "WiFi · karibu" }, null, 2);
  const bytes = new TextEncoder().encode(body);
  assert.equal(client.verifyWebhook(bytes, signature(body))?.kind, "collection");
  assert.equal(client.verifyWebhook(bytes, signature(JSON.stringify(JSON.parse(body)))), null);
});

test("rejects missing, wrong, stale and future signatures before database work", async () => {
  const body = JSON.stringify(payload());
  const now = Math.floor(Date.now() / 1000);
  for (const header of [
    null,
    "t=1,v1=invalid",
    signature(`${body} `),
    signature(body, now - 301),
    signature(body, now + 301),
  ]) {
    const { services, applied, scheduled } = harness();
    const response = await receiveNuruPayWebhook(request(body, header), services);
    assert.equal(response.status, 401);
    assert.equal(applied.length, 0);
    assert.equal(scheduled.length, 0);
  }
});

test("accepts the documented five-minute boundary", () => {
  const body = JSON.stringify(payload());
  const now = 1_800_000_000;
  assert.equal(
    client.verifyWebhook(new TextEncoder().encode(body), signature(body, now - 300), now)?.kind,
    "collection",
  );
});

test("rejects signed malformed JSON and a mismatched final status", async () => {
  for (const body of ["{", JSON.stringify({ ...payload(), type: "collection.failed" })]) {
    const { services, applied, scheduled } = harness();
    const response = await receiveNuruPayWebhook(request(body), services);
    assert.equal(response.status, 401);
    assert.equal(applied.length, 0);
    assert.equal(scheduled.length, 0);
  }
});

test("enforces endpoint test/live separation", async () => {
  const body = JSON.stringify({ ...payload(), mode: "live" });
  const { services, applied, scheduled } = harness();
  assert.equal((await receiveNuruPayWebhook(request(body), services)).status, 401);
  assert.equal(applied.length, 0);
  assert.equal(scheduled.length, 0);
});

test("rejects collection mode when it conflicts with the signed envelope", async () => {
  const event = payload();
  const body = JSON.stringify({ ...event, data: { ...event.data, mode: "live" } });
  const { services } = harness();
  assert.equal((await receiveNuruPayWebhook(request(body), services)).status, 401);
});

test("acknowledges signed future events without payment or controller effects", async () => {
  const body = JSON.stringify({
    id: "evt_future_fixture",
    type: "future.example",
    mode: "test",
    data: {},
  });
  const { services, applied, scheduled } = harness();
  services.findPayment = async () => {
    throw new Error("Must not query payments");
  };
  const response = await receiveNuruPayWebhook(request(body), services);
  assert.deepEqual(await response.json(), { received: true, ignored: true });
  assert.equal(response.status, 200);
  assert.equal(applied.length, 0);
  assert.equal(scheduled.length, 0);
});

test("acknowledges collections with no HashiNet order or an unrelated UUID", async () => {
  const event = payload();
  for (const orderId of [null, "another-system-order", "123e4567-e89b-42d3-a456-426614174002"]) {
    const body = JSON.stringify({ ...event, data: { ...event.data, order_id: orderId } });
    const { services, applied, scheduled } = harness();
    const response = await receiveNuruPayWebhook(request(body), services);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { received: true, ignored: true });
    assert.equal(applied.length, 0);
    assert.equal(scheduled.length, 0);
  }
});

test("refuses invalid currency, fee and amount without applying the event", async () => {
  const event = payload();
  for (const fields of [{ currency: "USD" }, { fee: -1 }, { fee: 1001 }, { amount: 1 }]) {
    const body = JSON.stringify({ ...event, data: { ...event.data, ...fields } });
    const { services, applied, scheduled } = harness();
    assert.equal((await receiveNuruPayWebhook(request(body), services)).status, 400);
    assert.equal(applied.length, 0);
    assert.equal(scheduled.length, 0);
  }
});

test("acknowledges only after storage commits, then schedules authorization", async () => {
  const { services } = harness();
  let persisted = false;
  let scheduled = false;
  services.applyEvent = async () => {
    persisted = true;
  };
  services.scheduleAuthorization = () => {
    assert.equal(persisted, true);
    scheduled = true;
  };
  const response = await receiveNuruPayWebhook(request(JSON.stringify(payload())), services);
  assert.equal(response.status, 200);
  assert.equal(persisted, true);
  assert.equal(scheduled, true);
});

for (const stage of ["findPayment", "applyEvent"] as const) {
  test(`returns retryable 503 on ${stage} failure and never schedules access`, async () => {
    const { services, scheduled } = harness();
    services[stage] = async () => {
      throw new Error("Offline database fixture");
    };
    const response = await receiveNuruPayWebhook(request(JSON.stringify(payload())), services);
    assert.equal(response.status, 503);
    assert.equal(scheduled.length, 0);
  });
}

test("rejects oversized streamed bodies even without Content-Length", async () => {
  const { services, applied } = harness();
  const response = await receiveNuruPayWebhook(request("x".repeat(65_537)), services);
  assert.equal(response.status, 413);
  assert.equal(applied.length, 0);
});

test("rejects oversized declared bodies before signature or storage", async () => {
  const { services, applied } = harness();
  const incoming = request("{}");
  incoming.headers.set("Content-Length", "65537");
  assert.equal((await receiveNuruPayWebhook(incoming, services)).status, 413);
  assert.equal(applied.length, 0);
});

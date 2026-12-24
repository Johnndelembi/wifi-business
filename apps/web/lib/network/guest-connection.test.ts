import assert from "node:assert/strict";
import { test } from "node:test";
import { sealCredential } from "../credentials.ts";
import { issueGuestConnection, readGuestConnection } from "./guest-connection.ts";

process.env.ENCRYPTION_KEY = "fixture-guest-connection-encryption-key-for-tests";
const now = 1_800_000_000_000;
const portalId = "fixture-portal";
const context = {
  clientMac: "10:00:00:00:00:01",
  clientIp: "192.0.2.1",
  apMac: "AA:00:00:00:00:01",
  ssidName: "Fixture Guest",
  radioId: 0 as const,
  siteId: "fixture-site",
  timestampMs: now,
};
test("guest connection tickets keep device identifiers opaque and are scoped to one portal", () => {
  const connection = issueGuestConnection(portalId, context);
  assert.deepEqual(readGuestConnection(connection.ticket, portalId, now), context);
  assert.equal(readGuestConnection(connection.ticket, "another-portal", now), null);
  for (const value of [context.clientMac, context.clientIp, context.apMac, context.siteId]) {
    assert.equal(connection.ticket.includes(value), false);
    assert.equal(connection.storageKey.includes(value), false);
  }
  assert.match(connection.storageKey, /^[0-9a-f]{64}$/);
  const refreshed = issueGuestConnection(portalId, { ...context, timestampMs: now + 1 });
  assert.equal(refreshed.storageKey, connection.storageKey);
  assert.notEqual(refreshed.ticket, connection.ticket);
  assert.notEqual(
    issueGuestConnection("another-portal", context).storageKey,
    connection.storageKey,
  );
  assert.notEqual(
    issueGuestConnection(portalId, { ...context, clientMac: "10:00:00:00:00:02" }).storageKey,
    connection.storageKey,
  );
});
test("missing, expired, malformed, altered and wrong-purpose tickets cannot start a checkout", () => {
  const { ticket } = issueGuestConnection(portalId, context);
  assert.equal(readGuestConnection(null, portalId, now), null);
  assert.equal(readGuestConnection("invalid", portalId, now), null);
  assert.equal(readGuestConnection("x".repeat(4097), portalId, now), null);
  assert.equal(readGuestConnection(ticket, portalId, now + 600_001), null);
  assert.equal(readGuestConnection(ticket, portalId, now - 60_001), null);
  const parts = ticket.split(".");
  parts[3] = Buffer.alloc(16).toString("base64url");
  assert.equal(readGuestConnection(parts.join("."), portalId, now), null);
  for (const payload of [
    [],
    { purpose: "another-purpose", portalId, context },
    { purpose: "guest-connection", portalId, context: { ...context, clientIp: "invalid" } },
  ]) {
    assert.equal(readGuestConnection(sealCredential(JSON.stringify(payload)), portalId, now), null);
  }
});

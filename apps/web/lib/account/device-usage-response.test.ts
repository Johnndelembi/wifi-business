import assert from "node:assert/strict";
import test from "node:test";
import { readDeviceUsage, validDeviceSessionId } from "./device-usage-response.ts";

const sessionId = "4bf7d26c-0dc7-49ab-8a8c-c7f2e2406ad1";

function ownerWithSession(session: Record<string, unknown> | null) {
  const filters: Array<[string, string, string]> = [];
  const owner = {
    accountId: "account-a",
    supabase: {
      from(table: string) {
        const query = {
          select() {
            return query;
          },
          eq(column: string, value: string) {
            filters.push([table, column, value]);
            return query;
          },
          async maybeSingle() {
            return { data: table === "account_device_sessions" ? session : null, error: null };
          },
        };
        return query;
      },
    },
  } as unknown as Parameters<typeof readDeviceUsage>[0];
  return { owner, filters };
}

test("usage request accepts a real UUID and rejects malformed session IDs", () => {
  assert.equal(validDeviceSessionId(sessionId), true);
  assert.equal(validDeviceSessionId(null), false);
  assert.equal(validDeviceSessionId("usage"), false);
});

test("usage lookup requires the owner's account and a real session", async () => {
  const { owner, filters } = ownerWithSession(null);
  const response = await readDeviceUsage(owner, sessionId);
  assert.equal(response.status, 404);
  assert.deepEqual(filters, [
    ["account_device_sessions", "account_id", "account-a"],
    ["account_device_sessions", "id", sessionId],
  ]);
});

test("a pending session has no invented usage and retains account-scoped cap lookup", async () => {
  const { owner, filters } = ownerWithSession({
    device_reference: null,
    access_point_reference: null,
    omada_site_id: null,
    omada_ssid_name: null,
    controller_confirmed_at: null,
    access_expires_at: null,
    state: "access_pending",
  });
  const response = await readDeviceUsage(owner, sessionId);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.usage, null);
  assert.equal(body.dataCapMb, null);
  assert.deepEqual(filters, [
    ["account_device_sessions", "account_id", "account-a"],
    ["account_device_sessions", "id", sessionId],
    ["device_access_authorizations", "account_id", "account-a"],
    ["device_access_authorizations", "device_session_id", sessionId],
  ]);
});

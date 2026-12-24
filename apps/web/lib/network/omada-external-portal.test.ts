import assert from "node:assert/strict";
import { test } from "node:test";
import { OmadaExternalPortalClient } from "./omada-external-portal.ts";

const context = {
  clientMac: "10:00:00:00:00:01",
  clientIp: "192.0.2.1",
  apMac: "AA:00:00:00:00:01",
  ssidName: "Fixture Guest",
  radioId: 0 as const,
  siteId: "fixture-site",
  timestampMs: 1_800_000_000_000,
};
const now = context.timestampMs;
test("Omada receives remaining milliseconds after login rather than an epoch timestamp", async () => {
  let clock = now;
  const requests: Record<string, unknown>[] = [];
  const api = new OmadaExternalPortalClient(
    { name: "fixture", password: "fixture-password" },
    "https://controller.example.invalid",
    "fixture-controller",
    async (url, init) => {
      if (url.endsWith("/login")) {
        clock += 2000;
        return new Response(JSON.stringify({ errorCode: 0, result: { token: "fixture-csrf" } }), {
          headers: { "Set-Cookie": "fixture=session; HttpOnly" },
        });
      }
      requests.push(JSON.parse(init?.body ?? "{}") as Record<string, unknown>);
      return Response.json({ errorCode: 0 });
    },
    () => clock,
  );
  const policy = { expiresAt: new Date(now + 60_000), speedLimitMbps: 5, dataLimitMb: 10 };
  await api.authorize(context, policy);
  assert.equal(requests[0]?.time, 58_000);
  assert.equal(requests[0]?.downloadRateLimitKbps, 5000);
  assert.equal(requests[0]?.totalTrafficLimitBytes, 10_000_000);
  clock += 10_000;
  await api.authorize(context, policy);
  assert.equal(requests[1]?.time, 46_000);
});
test("a deadline reached during login cannot send an authorization", async () => {
  let clock = now,
    authorizations = 0;
  const api = new OmadaExternalPortalClient(
    { name: "fixture", password: "fixture" },
    "https://controller.example.invalid",
    "fixture-controller",
    async (url) => {
      if (url.endsWith("/login")) {
        clock += 60_000;
        return new Response(JSON.stringify({ errorCode: 0, result: { token: "fixture" } }), {
          headers: { "Set-Cookie": "fixture=session" },
        });
      }
      authorizations++;
      return Response.json({ errorCode: 0 });
    },
    () => clock,
  );
  await assert.rejects(
    api.authorize(context, {
      expiresAt: new Date(now + 60_000),
      speedLimitMbps: null,
      dataLimitMb: null,
    }),
    /expired/,
  );
  assert.equal(authorizations, 0);
});

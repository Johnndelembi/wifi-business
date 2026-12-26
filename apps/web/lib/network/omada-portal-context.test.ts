import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseOmadaPortalHints,
  parseOmadaPortalQuery,
  resolveControllerPortalContext,
} from "./omada-portal-context.ts";

const now = 1_800_000_000_000;
const query = {
  clientMac: "10-00-00-00-00-01",
  clientIp: "192.0.2.1",
  apMac: "AA-00-00-00-00-01",
  ssidName: "Fixture Guest",
  radioId: "0",
  site: "fixture-site",
  t: String(now),
};
test("accepts Omada redirect MAC formatting and normalizes stored addresses", () => {
  const result = parseOmadaPortalQuery(query, now);
  assert.equal(result?.apMac, "AA:00:00:00:00:01");
  assert.equal(result?.clientMac, "10:00:00:00:00:01");
});
test("rejects expired and incomplete guest context", () => {
  assert.equal(parseOmadaPortalQuery({ ...query, t: String(now - 600_001) }, now), null);
  assert.equal(parseOmadaPortalQuery({ ...query, apMac: "invalid" }, now), null);
  assert.equal(parseOmadaPortalQuery({ ...query, site: "../another-site" }, now), null);
});

const ap = { siteId: query.site, apMac: query.apMac, ssidName: query.ssidName };
const client = {
  mac: query.clientMac,
  ip: query.clientIp,
  apMac: query.apMac,
  ssid: query.ssidName,
  radioId: 0,
  active: true,
};
test("recovers missing redirect parameters only from an exact live request-IP match", async () => {
  const context = await resolveControllerPortalContext(
    {},
    `::ffff:${client.ip}`,
    [ap],
    async () => [client],
    now,
  );
  assert.equal(context?.clientMac, "10:00:00:00:00:01");
  assert.equal(context?.timestampMs, now);
  assert.equal(
    await resolveControllerPortalContext({}, "192.0.2.2", [ap], async () => [client], now),
    null,
  );
  assert.equal(
    await resolveControllerPortalContext({}, null, [ap], async () => [client], now),
    null,
  );
});
test("accepts incomplete redirects when every supplied identity hint matches the live client", async () => {
  for (const hints of [
    { clientMac: query.clientMac },
    { clientMac: query.clientMac, site: query.site },
    { clientMac: query.clientMac, apMac: query.apMac },
    { clientMac: query.clientMac, clientIp: query.clientIp, radioId: query.radioId },
    { clientMac: query.clientMac, ssidName: query.ssidName, t: query.t },
  ]) {
    const context = await resolveControllerPortalContext(
      hints,
      null,
      [ap],
      async () => [client],
      now,
    );
    assert.equal(context?.clientMac, "10:00:00:00:00:01");
  }
});
test("uses current controller IP, radio and time after a redirect becomes stale", async () => {
  const stale = {
    ...query,
    clientIp: "192.0.2.250",
    radioId: "1",
    t: "1",
  };
  const context = await resolveControllerPortalContext(
    stale,
    null,
    [ap],
    async () => [client],
    now,
  );
  assert.equal(context?.clientIp, client.ip);
  assert.equal(context?.radioId, client.radioId);
  assert.equal(context?.timestampMs, now);
  assert.equal(parseOmadaPortalQuery(stale, now), null);
});
test("malformed mutable redirect fields cannot block a live MAC match", async () => {
  const context = await resolveControllerPortalContext(
    { ...query, clientIp: "", radioId: "unknown", t: "invalid" },
    null,
    [ap],
    async () => [client],
    now,
  );
  assert.equal(context?.clientIp, client.ip);
  assert.equal(context?.radioId, client.radioId);
});
test("blank optional redirect hints use the unique live controller client", async () => {
  const context = await resolveControllerPortalContext(
    { clientMac: query.clientMac, apMac: "", site: "", ssidName: "" },
    null,
    [ap],
    async () => [client],
    now,
  );
  assert.equal(context?.clientMac, "10:00:00:00:00:01");
  const local = await resolveControllerPortalContext(
    { clientMac: "", clientIp: "" },
    client.ip,
    [ap],
    async () => [client],
    now,
  );
  assert.equal(local?.clientMac, "10:00:00:00:00:01");
});
test("rejects malformed or contradictory supplied identity details", async () => {
  for (const bad of [
    { ...query, clientMac: "invalid" },
    { clientMac: query.clientMac, apMac: "invalid" },
    { clientMac: query.clientMac, site: "../other-site" },
    { clientMac: query.clientMac, ssidName: "Another Guest" },
    { clientMac: query.clientMac, ssidName: "x".repeat(33) },
  ]) {
    assert.equal(
      await resolveControllerPortalContext(bad, "203.0.113.1", [ap], async () => [client], now),
      null,
    );
  }
  const current = await resolveControllerPortalContext(
    query,
    "203.0.113.1",
    [ap],
    async () => [client],
    now,
  );
  assert.equal(current?.clientMac, "10:00:00:00:00:01");
});
test("an IP-only LAN fallback cannot override a contradictory supplied IP", async () => {
  assert.equal(
    await resolveControllerPortalContext(
      { clientIp: "192.0.2.250", site: query.site },
      client.ip,
      [ap],
      async () => [client],
      now,
    ),
    null,
  );
});
test("rejects inactive, malformed, foreign-AP and foreign-SSID controller clients", async () => {
  for (const change of [
    { active: false },
    { mac: "invalid" },
    { ip: "invalid" },
    { apMac: "AA:00:00:00:00:02" },
    { ssid: "Another Guest" },
    { radioId: 9 },
  ]) {
    assert.equal(
      await resolveControllerPortalContext(
        query,
        null,
        [ap],
        async () => [{ ...client, ...change }],
        now,
      ),
      null,
    );
  }
});
test("never falls back from an explicit foreign or invalid MAC to a request-IP match", async () => {
  for (const change of [
    { clientMac: "10:00:00:00:00:99" },
    { clientMac: "invalid" },
    { apMac: "invalid" },
    { site: "another-account-site" },
    { ssidName: "Another Guest" },
  ]) {
    assert.equal(
      await resolveControllerPortalContext(
        { ...query, ...change },
        client.ip,
        [ap],
        async () => [client],
        now,
      ),
      null,
    );
  }
});
test("rejects ambiguous IP matches across account sites and reads each candidate site once", async () => {
  const sites: string[] = [];
  const result = await resolveControllerPortalContext(
    {},
    client.ip,
    [ap, { ...ap, apMac: "AA:00:00:00:00:03" }, { ...ap, siteId: "second-site" }],
    async (site) => {
      sites.push(site);
      return [client];
    },
    now,
  );
  assert.equal(result, null);
  assert.deepEqual(sites, [ap.siteId, "second-site"]);
});
test("multiple account APs can still identify one exact live client", async () => {
  const context = await resolveControllerPortalContext(
    { clientMac: query.clientMac },
    null,
    [ap, { ...ap, apMac: "AA:00:00:00:00:03" }, { ...ap, siteId: "second-site" }],
    async (siteId) => (siteId === ap.siteId ? [client] : []),
    now,
  );
  assert.equal(context?.clientMac, "10:00:00:00:00:01");
  assert.equal(context?.apMac, "AA:00:00:00:00:01");
});

test("a fresh Omada redirect can acquire its connection after the controller lists the client", async () => {
  let observations = 0;
  const observe = async () => {
    observations += 1;
    return observations === 1 ? [] : [client];
  };
  // Behind Vercel, the HTTP peer is the router's public IP, not the client's WiFi IP.
  const peer = "203.0.113.99";
  assert.equal(await resolveControllerPortalContext(query, peer, [ap], observe, now), null);
  const ready = await resolveControllerPortalContext(query, peer, [ap], observe, now + 2000);
  assert.equal(ready?.clientMac, "10:00:00:00:00:01");
  assert.equal(ready?.clientIp, "192.0.2.1");
  assert.equal(ready?.timestampMs, now + 2000);
});

test("public redirect preflight accepts valid partial or old MAC hints", () => {
  assert.equal(parseOmadaPortalHints({})?.clientMac, null);
  assert.equal(
    parseOmadaPortalHints({ clientMac: query.clientMac })?.clientMac,
    client.mac.replaceAll("-", ":"),
  );
  assert.equal(
    parseOmadaPortalHints({ clientMac: "100000000001" })?.clientMac,
    "10:00:00:00:00:01",
  );
  assert.equal(parseOmadaPortalQuery({ clientMac: query.clientMac }, now), null);
  for (const bad of [{ clientMac: "invalid" }, { clientMac: query.clientMac, apMac: "invalid" }])
    assert.equal(parseOmadaPortalHints(bad), null);
  assert.ok(parseOmadaPortalHints({ ...query, clientIp: "", radioId: "9", t: "invalid" }));
  assert.ok(parseOmadaPortalQuery(query, now));
});

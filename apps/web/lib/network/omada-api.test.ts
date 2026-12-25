import assert from "node:assert/strict";
import { test } from "node:test";
import { controllerFetch } from "./controller-http.ts";
import { OmadaApi, OmadaError } from "./omada-api.ts";

type Row = Record<string, unknown>;
function object(value: unknown): Row {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Row) : {};
}
const config = {
  origin: "https://controller.example",
  controllerId: "fixture-controller",
  clientId: "fixture-client",
  clientSecret: "fixture-secret",
};
test("guest cutoff uses unauth, then verifies authorization records and pending portal status", async () => {
  const calls: string[] = [];
  let valid = true,
    authStatus = 2;
  const api = new OmadaApi(config, async (url, init = {}) => {
    const path = new URL(url).pathname;
    calls.push(`${init.method ?? "GET"} ${path}`);
    let result: unknown = null;
    if (path.includes("/authorize/token")) result = { accessToken: "fixture-token" };
    else if (path.endsWith("/unauth")) {
      valid = false;
      authStatus = 1;
    } else if (path.endsWith("/authed-records"))
      result = { data: [{ mac: "10-00-00-00-00-01", valid }] };
    else
      result = {
        data: [
          {
            mac: "10:00:00:00:00:01",
            apMac: "AA:00:00:00:00:01",
            ssid: "Fixture Guest",
            active: true,
            authStatus,
          },
        ],
      };
    return Response.json({ errorCode: 0, result });
  });
  assert.equal(
    await api.guestAccessRevoked(
      "fixture-site",
      "10:00:00:00:00:01",
      "AA:00:00:00:00:01",
      "Fixture Guest",
    ),
    false,
  );
  await api.unauthorizeGuest("fixture-site", "10:00:00:00:00:01");
  assert.equal(
    await api.guestAccessRevoked(
      "fixture-site",
      "10:00:00:00:00:01",
      "AA:00:00:00:00:01",
      "Fixture Guest",
    ),
    true,
  );
  assert.ok(
    calls.some(
      (call) =>
        call ===
        "POST /openapi/v1/fixture-controller/sites/fixture-site/hotspot/clients/10-00-00-00-00-01/unauth",
    ),
  );
});
test("unknown authorization records and authentication-free access cannot confirm cutoff", async () => {
  for (const malformed of [false, true]) {
    const api = new OmadaApi(config, async (url) => {
      const path = new URL(url).pathname;
      return Response.json({
        errorCode: 0,
        result: path.includes("/authorize/token")
          ? { accessToken: "fixture-token" }
          : path.endsWith("/authed-records")
            ? { data: malformed ? [{ unexpected: true }] : [] }
            : {
                data: [
                  {
                    mac: "10:00:00:00:00:01",
                    apMac: "AA:00:00:00:00:01",
                    ssid: "Fixture Guest",
                    active: true,
                    authStatus: 3,
                  },
                ],
              },
      });
    });
    if (malformed)
      await assert.rejects(
        api.guestAccessRevoked(
          "fixture-site",
          "10:00:00:00:00:01",
          "AA:00:00:00:00:01",
          "Fixture Guest",
        ),
        /unsupported/,
      );
    else
      assert.equal(
        await api.guestAccessRevoked(
          "fixture-site",
          "10:00:00:00:00:01",
          "AA:00:00:00:00:01",
          "Fixture Guest",
        ),
        false,
      );
  }
});
test("inactive, missing or differently associated clients never prove cutoff", async () => {
  const expected = {
    mac: "10:00:00:00:00:01",
    apMac: "AA:00:00:00:00:01",
    ssid: "Fixture Guest",
    active: true,
    authStatus: 1,
  };
  for (const clients of [
    [],
    [{ ...expected, active: false }],
    [{ ...expected, apMac: "AA:00:00:00:00:02" }],
    [{ ...expected, ssid: "Other WiFi" }],
  ]) {
    const api = new OmadaApi(config, async (url) => {
      const path = new URL(url).pathname;
      return Response.json({
        errorCode: 0,
        result: path.includes("/authorize/token")
          ? { accessToken: "fixture-token" }
          : path.endsWith("/authed-records")
            ? { data: [] }
            : { data: clients },
      });
    });
    assert.equal(
      await api.guestAccessRevoked("fixture-site", expected.mac, expected.apMac, expected.ssid),
      false,
    );
  }
});
test("cutoff after an SSID rename requires the same AP and an old or current SSID", async () => {
  for (const [ssid, apMac, valid, expected] of [
    ["Old Guest", "AA:00:00:00:00:01", false, true],
    ["New Guest", "AA:00:00:00:00:01", false, true],
    ["Other WiFi", "AA:00:00:00:00:01", false, false],
    ["New Guest", "AA:00:00:00:00:02", false, false],
    ["New Guest", "AA:00:00:00:00:01", true, false],
  ] as const) {
    const api = new OmadaApi(config, async (url) => {
      const path = new URL(url).pathname;
      return Response.json({
        errorCode: 0,
        result: path.includes("/authorize/token")
          ? { accessToken: "fixture-token" }
          : path.endsWith("/authed-records")
            ? { data: [{ mac: "10:00:00:00:00:01", valid }] }
            : {
                data: [{ mac: "10:00:00:00:00:01", apMac, ssid, active: true, authStatus: 1 }],
              },
      });
    });
    assert.equal(
      await api.guestAccessRevoked("fixture-site", "10:00:00:00:00:01", "AA:00:00:00:00:01", [
        "Old Guest",
        "New Guest",
      ]),
      expected,
    );
  }
});
function fixture(denyPortal = false) {
  const calls: { path: string; method: string; body: Row }[] = [];
  let group = false,
    ssid: Row | null = null,
    portal: Row | null = null,
    access: Row = {},
    assigned = false;
  const transport: typeof controllerFetch = async (url, init = {}) => {
    const path = new URL(url).pathname,
      method = init.method ?? "GET",
      body = typeof init.body === "string" ? object(JSON.parse(init.body)) : {};
    calls.push({ path, method, body });
    let result: unknown = null;
    if (path.includes("/authorize/token")) result = { accessToken: "fixture-access-token" };
    else if (path.endsWith("/wireless-network/wlans")) {
      if (method === "POST") group = true;
      else result = group ? [{ name: "HashiNet-ap-fixture", wlanId: "wlan-fixture" }] : [];
    } else if (path.endsWith("/ssids")) {
      if (method === "POST") ssid = { ...body, ssidId: "ssid-fixture" };
      else result = { data: ssid === null ? [] : [ssid] };
    } else if (path.endsWith("/portals")) result = portal === null ? [] : [portal];
    else if (path.endsWith("/portal")) {
      portal = { ...body, id: "portal-fixture" };
    } else if (path.endsWith("/portal/portal-fixture")) {
      if (method === "PATCH") portal = { ...body, id: "portal-fixture" };
      else result = denyPortal ? { ...portal, authType: 0 } : portal;
    } else if (path.endsWith("/setting/access-control")) {
      if (method === "PATCH") access = body;
      else result = access;
    } else if (path.endsWith("/update-basic-config")) {
      ssid = { ...ssid, ...body };
    } else if (path.endsWith("/override"))
      result = { ssidOverrides: assigned ? [{ ssidId: "ssid-fixture" }] : [] };
    else if (path.endsWith("/wlan-group")) assigned = true;
    else throw new Error("Unexpected fixture API request.");
    return Response.json({ errorCode: 0, result });
  };
  return { api: new OmadaApi(config, transport), calls };
}

test("configures portal and access controls before enabling and assigning guest WiFi", async () => {
  const { api, calls } = fixture();
  const result = await api.configureGuestWifi(
    "site-fixture",
    "AA:00:00:00:00:01",
    "ap-fixture",
    "Fixture Guest",
    "https://wifi.example/wifi/fixture",
  );
  assert.equal(result.ssidId, "ssid-fixture");
  const create = calls.find((c) => c.method === "POST" && c.path.endsWith("/ssids"));
  assert.equal(create?.body.security, 3);
  assert.equal(create?.body.broadcast, false);
  assert.equal(object(create?.body.pskSetting).versionPsk, 2);
  const gate = calls.findIndex(
    (c) => c.method === "GET" && c.path.endsWith("/portal/portal-fixture"),
  );
  const restrictions = calls.findIndex(
    (c) => c.method === "GET" && c.path.endsWith("/setting/access-control"),
  );
  const open = calls.findIndex(
    (c) => c.path.endsWith("/update-basic-config") && c.body.security === 0,
  );
  const assigned = calls.findIndex((c) => c.method === "PATCH" && c.path.endsWith("/wlan-group"));
  assert.ok(gate >= 0 && restrictions > gate && open > restrictions && assigned > open);
  const portal = calls.find((c) => c.method === "POST" && c.path.endsWith("/portal"));
  assert.equal(portal?.body.authType, 4);
  assert.equal(object(portal?.body.externalPortal).serverUrl, "wifi.example/wifi/fixture");
});
test("keeps the SSID protected when the controller does not confirm the portal", async () => {
  const { api, calls } = fixture(true);
  await assert.rejects(
    api.configureGuestWifi(
      "site-fixture",
      "AA:00:00:00:00:01",
      "ap-fixture",
      "Fixture Guest",
      "https://wifi.example/wifi/fixture",
    ),
    /not confirmed/,
  );
  assert.equal(
    calls.some((c) => c.body.security === 0),
    false,
  );
  assert.equal(
    calls.some((c) => c.path.endsWith("/wlan-group")),
    false,
  );
});
test("an existing AP portal is updated to a new origin with confirmed restricted access", async () => {
  const { api, calls } = fixture();
  await api.configureGuestWifi(
    "site-fixture",
    "AA:00:00:00:00:01",
    "ap-fixture",
    "Fixture Guest",
    "http://192.168.50.22:3006/wifi/fixture",
  );
  const checkpoint = calls.length;
  await api.configureGuestWifi(
    "site-fixture",
    "AA:00:00:00:00:01",
    "ap-fixture",
    "Fixture Guest",
    "https://wifi-business.vercel.app/wifi/fixture",
  );
  const refresh = calls.slice(checkpoint);
  const portal = refresh.find(
    (c) => c.method === "PATCH" && c.path.endsWith("/portal/portal-fixture"),
  );
  assert.equal(
    object(portal?.body.externalPortal).serverUrl,
    "wifi-business.vercel.app/wifi/fixture",
  );
  assert.equal(object(portal?.body.externalPortal).serverUrlScheme, "https");
  const access = refresh.find(
    (c) => c.method === "PATCH" && c.path.endsWith("/setting/access-control"),
  );
  assert.deepEqual(access?.body.preAuthAccessPolicies, [
    { type: 2, url: "wifi-business.vercel.app" },
  ]);
  assert.equal(access?.body.freeAuthClientEnable, false);
  assert.equal(
    refresh.some((c) => c.method === "POST" && c.path.endsWith("/ssids")),
    false,
  );
});

test("device-management host changes preserve unrelated global settings and require readback", async () => {
  let host = "old.example.com";
  const writes: Row[] = [];
  const api = new OmadaApi(config, async (url, init = {}) => {
    if (url.includes("/authorize/token"))
      return Response.json({ errorCode: 0, result: { accessToken: "fixture-token" } });
    assert.ok(url.endsWith("/controller/setting/general"));
    if (init.method === "PATCH") {
      const body = typeof init.body === "string" ? object(JSON.parse(init.body)) : {};
      writes.push(body);
      host = String(object(body.deviceManage).deviceHost);
      return Response.json({ errorCode: 0 });
    }
    return Response.json({
      errorCode: 0,
      result: {
        general: { name: "Fixture controller" },
        deviceManage: { deviceHostEnable: true, deviceHost: host },
      },
    });
  });
  await api.ensureDeviceManagementHost("controller.example.com");
  await api.ensureDeviceManagementHost("controller.example.com");
  assert.deepEqual(writes, [
    { deviceManage: { deviceHostEnable: true, deviceHost: "controller.example.com" } },
  ]);
});
test("controller transport refuses cleartext and credential-bearing origins", async () => {
  await assert.rejects(controllerFetch("http://controller.example"), /HTTPS/);
  await assert.rejects(controllerFetch("https://user:password@controller.example"), /HTTPS/);
});

test("creates a site using the controller's documented string scenario list", async () => {
  let created = false,
    scenario: unknown = null;
  const api = new OmadaApi(config, async (url, init = {}) => {
    if (url.includes("/authorize/token"))
      return Response.json({ errorCode: 0, result: { accessToken: "fixture-token" } });
    if (new URL(url).pathname.endsWith("/scenarios"))
      return Response.json({ errorCode: 0, result: ["Office", "Others"] });
    if (init.method === "POST") {
      const body = typeof init.body === "string" ? object(JSON.parse(init.body)) : {};
      scenario = body.scenario;
      created = true;
      return Response.json({ errorCode: 0 });
    }
    return Response.json({
      errorCode: 0,
      result: {
        data: created ? [{ name: "HashiNet-account-fixture", siteId: "site-fixture" }] : [],
      },
    });
  });
  assert.equal(
    await api.ensureSite("account-fixture", "fixture", "FixtureOnly!9a"),
    "site-fixture",
  );
  assert.equal(scenario, "Others");
});

test("direct adoption sends AP credentials to the supported API without cloud key import", async () => {
  const calls: string[] = [];
  const api = new OmadaApi(config, async (url, init = {}) => {
    calls.push(new URL(url).pathname);
    if (url.includes("/authorize/token"))
      return Response.json({ errorCode: 0, result: { accessToken: "fixture-token" } });
    assert.ok(url.endsWith("/devices/AA-00-00-00-00-01/start-adopt"));
    assert.deepEqual(JSON.parse(typeof init.body === "string" ? init.body : "null"), {
      username: "fixture-admin",
      password: "FixturePassword!",
    });
    return Response.json({ errorCode: 0 });
  });
  await api.startAdoption("fixture-site", "AA:00:00:00:00:01", "fixture-admin", "FixturePassword!");
  assert.equal(
    calls.some((p) => p.includes("multi-devices")),
    false,
  );
});

test("adoption results must identify the exact requested device", async () => {
  for (const address of ["AA-00-00-00-00-01", "AA-00-00-00-00-02"]) {
    const api = new OmadaApi(config, async (url) =>
      Response.json(
        url.includes("/authorize/token")
          ? { errorCode: 0, result: { accessToken: "fixture-token" } }
          : { errorCode: 0, result: { deviceMac: address, adoptErrorCode: 0 } },
      ),
    );
    if (address.endsWith("01"))
      assert.equal(await api.adoptionResult("fixture-site", "AA:00:00:00:00:01"), 0);
    else
      await assert.rejects(
        api.adoptionResult("fixture-site", "AA:00:00:00:00:01"),
        /device identity/,
      );
  }
});

test("controller errors retain a safe operation/code and never expose provider secrets", async () => {
  const api = new OmadaApi(config, async (url) =>
    Response.json(
      url.includes("/authorize/token")
        ? { errorCode: 0, result: { accessToken: "fixture-token" } }
        : { errorCode: -39003, msg: "FIXTURE-PRIVATE-PASSWORD" },
    ),
  );
  await assert.rejects(
    api.startAdoption("fixture-site", "AA:00:00:00:00:01", "fixture", "FIXTURE-PRIVATE-PASSWORD"),
    (error) =>
      error instanceof OmadaError &&
      error.code === -39003 &&
      error.message.includes("AP adoption") &&
      !error.message.includes("PRIVATE"),
  );
});

test("Inform URLs come from the controller and must use the configured advertised host", async () => {
  const value =
    "omada://controller.example/site-fixture?dPort=29810&mPort=29814&omadacId=fixture-site";
  const api = new OmadaApi(config, async (url) =>
    Response.json(
      url.includes("/authorize/token")
        ? { errorCode: 0, result: { accessToken: "fixture-token" } }
        : { errorCode: 0, result: { siteUrl: value } },
    ),
  );
  assert.equal(await api.siteInformUrl("fixture-site", "controller.example"), value);
  await assert.rejects(api.siteInformUrl("fixture-site", "other.example"), /advertised address/);
});

test("inventory alone cannot claim a Pending or an unconfirmed AP", async () => {
  const api = new OmadaApi(config, async (url) =>
    Response.json(
      url.includes("/authorize/token")
        ? { errorCode: 0, result: { accessToken: "fixture-token" } }
        : {
            errorCode: 0,
            result: { data: [{ mac: "AA-00-00-00-00-01", sn: "FIXTURE-SERIAL", status: 2 }] },
          },
    ),
  );
  assert.equal(await api.ownedDevice("fixture-site", "FIXTURE-SERIAL", null), null);
  assert.equal(await api.ownedDevice("fixture-site", "FIXTURE-SERIAL", "AA:00:00:00:00:01"), null);
});

test("confirmed MAC ownership still rejects conflicting serial or account site", async () => {
  for (const device of [
    { mac: "AA-00-00-00-00-01", sn: "OTHER-SERIAL", status: 1 },
    { mac: "AA-00-00-00-00-01", site: "other-site", status: 1 },
  ]) {
    const api = new OmadaApi(config, async (url) =>
      Response.json(
        url.includes("/authorize/token")
          ? { errorCode: 0, result: { accessToken: "fixture-token" } }
          : { errorCode: 0, result: { data: [device] } },
      ),
    );
    await assert.rejects(
      api.ownedDevice("fixture-site", "FIXTURE-SERIAL", "AA:00:00:00:00:01"),
      OmadaError,
    );
  }
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { guestPortalUrl, machineLanAddress, resolvePortalOrigin } from "./portal-address.mjs";

const portalId = "10000000-0000-4000-8000-000000000001";
const local = {
  siteUrl: "http://localhost:3006",
  vercel: null,
  deployment: null,
  productionHost: null,
  deploymentHost: null,
};
function nic(address: string) {
  return [
    {
      address,
      family: "IPv4" as const,
      internal: false,
      netmask: "255.255.255.0",
      cidr: `${address}/24`,
      mac: "02:00:00:00:00:01",
    },
  ];
}
const network = {
  bridge100: nic("192.168.64.1"),
  utun3: nic("10.0.0.5"),
  en0: nic("192.168.50.22"),
};

test("localhost portal links use the physical machine address and preserve the account path", () => {
  const origin = resolvePortalOrigin(local, network);
  assert.equal(origin, "http://192.168.50.22:3006");
  assert.equal(guestPortalUrl(portalId, origin), `http://192.168.50.22:3006/wifi/${portalId}`);
});
test("a changed LAN address changes the resolved portal without a per-portal environment value", () => {
  assert.equal(
    resolvePortalOrigin(local, { en0: nic("192.168.50.23") }),
    "http://192.168.50.23:3006",
  );
  assert.notEqual(
    resolvePortalOrigin(local, network),
    resolvePortalOrigin(local, { en0: nic("192.168.50.23") }),
  );
});
test("loopback IPs and alternate local ports resolve to the same machine", () => {
  for (const siteUrl of ["http://127.0.0.1:4567", "http://[::1]:4567"])
    assert.equal(resolvePortalOrigin({ ...local, siteUrl }, network), "http://192.168.50.22:4567");
});
test("public site origins are preserved without inspecting local interfaces", () => {
  assert.equal(
    resolvePortalOrigin({ ...local, siteUrl: "https://wifi-business.vercel.app/" }, {}),
    "https://wifi-business.vercel.app",
  );
  assert.equal(
    resolvePortalOrigin({ ...local, siteUrl: "https://wifi.example.com" }, {}),
    "https://wifi.example.com",
  );
});
test("Vercel production uses its canonical domain even if a localhost value was copied", () => {
  assert.equal(
    resolvePortalOrigin(
      {
        ...local,
        vercel: "1",
        deployment: "production",
        productionHost: "wifi-business.vercel.app",
        deploymentHost: "hashinet-deployment.vercel.app",
      },
      {},
    ),
    "https://wifi-business.vercel.app",
  );
});
test("Vercel previews use their deployment domain and a configured custom site URL takes priority", () => {
  const preview = {
    ...local,
    siteUrl: null,
    vercel: "1",
    deployment: "preview",
    productionHost: "wifi-business.vercel.app",
    deploymentHost: "hashinet-preview.vercel.app",
  };
  assert.equal(resolvePortalOrigin(preview, {}), "https://hashinet-preview.vercel.app");
  assert.equal(
    resolvePortalOrigin({ ...preview, siteUrl: "https://preview.example.com" }, {}),
    "https://preview.example.com",
  );
});
test("invalid or insecure public origins cannot become controller portal targets", () => {
  for (const siteUrl of [
    "http://example.com",
    "https://user:password@example.com",
    "https://example.com/path",
    "https://example.com?url=other",
    "javascript:alert(1)",
  ])
    assert.throws(() => resolvePortalOrigin({ ...local, siteUrl }, network));
  assert.throws(() => guestPortalUrl("../other-account", "https://example.com"));
});
test("missing LAN or Vercel domain configuration fails instead of advertising localhost", () => {
  assert.throws(() => machineLanAddress({ bridge100: nic("192.168.64.1") }), /LAN address/);
  assert.throws(
    () => resolvePortalOrigin({ ...local, vercel: "1", deployment: "production" }, {}),
    /public site URL/,
  );
});

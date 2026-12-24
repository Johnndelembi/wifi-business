import assert from "node:assert/strict";
import { test } from "node:test";
import { bindingDevice } from "./device-binding.ts";

test("bindings normalize a unicast MAC and an exact IPv4 address", () => {
  assert.deepEqual(bindingDevice({ mac: "10-00-00-00-00-01", ip: "192.0.2.1" }), {
    mac: "10:00:00:00:00:01",
    ip: "192.0.2.1",
  });
  for (const value of [
    null,
    {},
    { mac: "FF:FF:FF:FF:FF:FF", ip: "192.0.2.1" },
    { mac: "10:00:00:00:00:01", ip: "127.0.0.1" },
    { mac: "10:00:00:00:00:01", ip: "192.0.2.0/24" },
  ])
    assert.equal(bindingDevice(value), null);
});

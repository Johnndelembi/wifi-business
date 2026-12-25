import assert from "node:assert/strict";
import https from "node:https";
import { test } from "node:test";
import { controllerFetch } from "./controller-http.ts";

test("preview refuses controller traffic before opening a connection", async (t) => {
  const previous = process.env.VERCEL_ENV;
  process.env.VERCEL_ENV = "preview";
  t.after(() => {
    if (previous === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previous;
  });
  const request = t.mock.method(https, "request", () => {
    throw new Error("unexpected network call");
  });
  await assert.rejects(
    controllerFetch("https://controller.example/openapi/authorize/token", { method: "POST" }),
    /disabled in preview/,
  );
  assert.equal(request.mock.callCount(), 0);
});

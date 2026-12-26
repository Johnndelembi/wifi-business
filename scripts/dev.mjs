import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { resolvePortalOrigin } from "../apps/web/lib/network/portal-address.mjs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const preview = process.argv.includes("--preview");
const runNetworkJobs = process.env.HASHINET_DEV_NETWORK_JOBS !== "0";
let stopping = false;
function currentOrigin() {
  try {
    return resolvePortalOrigin();
  } catch {
    return null;
  }
}
let lastOrigin = currentOrigin();
function startServer() {
  const server = spawn(
    process.execPath,
    [resolve("../../node_modules/next/dist/bin/next"), preview ? "start" : "dev", "-p", "3006"],
    { stdio: "inherit", env: process.env },
  );
  server.on("exit", (code) => {
    if (child !== server) return;
    clearInterval(timer);
    process.exitCode = code ?? 0;
  });
  return server;
}
let child = startServer();
async function restartServer() {
  const previous = child;
  child = null;
  if (previous !== null)
    await new Promise((done) => {
      const timeout = setTimeout(() => {
        previous.kill("SIGKILL");
        done();
      }, 5000);
      previous.once("exit", () => {
        clearTimeout(timeout);
        done();
      });
      previous.kill("SIGTERM");
    });
  if (!stopping) child = startServer();
}
let running = false;
const timer = setInterval(async () => {
  const secret = process.env.CRON_SECRET ?? "";
  if (running || stopping || !runNetworkJobs) return;
  running = true;
  try {
    const origin = currentOrigin();
    if (!preview && origin !== null && origin !== lastOrigin) {
      // Next.js reads allowedDevOrigins at startup; refresh it after DHCP changes.
      lastOrigin = origin;
      await restartServer();
    }
    if (secret.length < 32) return;
    await fetch("http://127.0.0.1:3006/api/jobs/network", {
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
  } finally {
    running = false;
  }
}, 15_000);
function stop(signal) {
  stopping = true;
  clearInterval(timer);
  child?.kill(signal);
}
process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

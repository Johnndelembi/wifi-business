import { networkInterfaces } from "node:os";

/** @typedef {{siteUrl: string|null, vercel: string|null, deployment: string|null, productionHost: string|null, deploymentHost: string|null}} SiteEnvironment */

/** @param {string} hostname */
function loopback(hostname) {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.startsWith("127.") ||
    hostname === "[::1]"
  );
}

/** @param {string} hostname */
function privateIpv4(hostname) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname);
}

/** @param {ReturnType<typeof networkInterfaces>} interfaces */
export function machineLanAddress(interfaces = networkInterfaces()) {
  const candidates = [];
  for (const [name, rows] of Object.entries(interfaces)) {
    if (
      /^(?:lo(?:\d+)?$|utun|tun\d|tap\d|bridge|docker|veth|virbr|vmnet|tailscale|wg\d|br-)/i.test(
        name,
      )
    )
      continue;
    for (const row of rows ?? []) {
      if (!row.internal && row.family === "IPv4" && privateIpv4(row.address))
        candidates.push({ name, address: row.address });
    }
  }
  candidates.sort(
    (a, b) =>
      Number(!/^(en0|eth0|wlan0|Wi-Fi|Ethernet)$/i.test(a.name)) -
      Number(!/^(en0|eth0|wlan0|Wi-Fi|Ethernet)$/i.test(b.name)),
  );
  const address = candidates[0]?.address ?? null;
  if (address === null)
    throw new Error(
      "No reachable LAN address was found. Connect this machine to the AP's network or configure the public site URL.",
    );
  return address;
}

/** @returns {SiteEnvironment} */
function environment() {
  return {
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? null,
    vercel: process.env.VERCEL ?? null,
    deployment: process.env.VERCEL_ENV ?? null,
    productionHost: process.env.VERCEL_PROJECT_PRODUCTION_URL ?? null,
    deploymentHost: process.env.VERCEL_URL ?? null,
  };
}

/** @param {string} value */
function siteOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Configure a valid site URL origin.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.pathname !== "/" ||
    url.search !== "" ||
    url.hash !== "" ||
    url.username !== "" ||
    url.password !== ""
  )
    throw new Error("The site URL must be an HTTP(S) origin without a path or credentials.");
  return url;
}

/** The same resolver supplies dashboard links, controller policy and local dev origins.
 * @param {SiteEnvironment} settings
 * @param {ReturnType<typeof networkInterfaces>|null} interfaces
 */
export function resolvePortalOrigin(settings = environment(), interfaces = null) {
  const onVercel = settings.vercel === "1" || settings.deployment !== null;
  const configured =
    settings.siteUrl === null || settings.siteUrl === "" ? null : siteOrigin(settings.siteUrl);
  const configuredLocal =
    configured !== null && (loopback(configured.hostname) || privateIpv4(configured.hostname));
  if (configured !== null && !(onVercel && configuredLocal)) {
    if (loopback(configured.hostname)) {
      configured.hostname = machineLanAddress(interfaces ?? networkInterfaces());
      return configured.origin;
    }
    if (configured.protocol !== "https:" && !privateIpv4(configured.hostname))
      throw new Error("The public site URL must use HTTPS.");
    return configured.origin;
  }
  if (onVercel) {
    const host =
      settings.deployment === "preview"
        ? (settings.deploymentHost ?? settings.productionHost)
        : (settings.productionHost ?? settings.deploymentHost);
    if (host === null || !/^[a-z0-9.-]+$/i.test(host))
      throw new Error(
        "Configure the public site URL or enable Vercel's system environment variables.",
      );
    const url = siteOrigin(`https://${host}`);
    if (loopback(url.hostname) || privateIpv4(url.hostname))
      throw new Error("A Vercel portal requires a public HTTPS host.");
    return url.origin;
  }
  return `http://${machineLanAddress(interfaces ?? networkInterfaces())}:3006`;
}

/** @param {string} portalId
 * @param {string} origin
 */
export function guestPortalUrl(portalId, origin = resolvePortalOrigin()) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(portalId))
    throw new Error("Invalid guest portal identifier.");
  return new URL(`/wifi/${portalId}`, origin).toString();
}

/** The controller has its own host; a public website never becomes an Omada device endpoint. */
export function controllerDeviceHost() {
  const controllerOrigin = process.env.OMADA_CONTROLLER_ORIGIN ?? "";
  let hostname = "";
  try {
    hostname = new URL(controllerOrigin).hostname;
  } catch {
    return null;
  }
  if (loopback(hostname)) return machineLanAddress();
  const host = process.env.OMADA_INFORM_HOST?.trim() ?? "";
  return /^[a-z0-9.-]+$/i.test(host) && host.length > 0 && !loopback(host) ? host : null;
}

export function guestDevelopmentOrigins() {
  try {
    return [new URL(resolvePortalOrigin()).hostname];
  } catch {
    return [];
  }
}

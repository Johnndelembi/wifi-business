import type { OmadaPortalContext } from "@/lib/network/omada-portal-context";
import { controllerFetch } from "./controller-http.ts";

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function controllerSucceeded(value: unknown) {
  const payload = record(value);
  return payload?.errorCode === 0;
}

function csrfToken(value: unknown) {
  const payload = record(value);
  const result = record(payload?.result);
  return typeof result?.token === "string" && result.token.length > 0 ? result.token : null;
}

function sessionCookies(response: Response) {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";", 1)[0])
    .filter((cookie) => cookie.length > 0)
    .join("; ");
}

export class OmadaExternalPortalClient {
  private readonly baseUrl: string;
  private readonly operatorName: string;
  private readonly operatorPassword: string;
  private readonly transport: typeof controllerFetch;
  private readonly now: () => number;

  constructor(
    operator: { name: string; password: string },
    controllerOrigin = process.env.OMADA_CONTROLLER_ORIGIN,
    controllerId = process.env.OMADA_CONTROLLER_ID,
    transport: typeof controllerFetch = controllerFetch,
    now: () => number = Date.now,
  ) {
    if (!controllerOrigin || !controllerId || !operator.name || !operator.password) {
      throw new Error("Omada External Portal credentials are not configured.");
    }
    const parsedOrigin = new URL(controllerOrigin);
    if (
      parsedOrigin.protocol !== "https:" ||
      parsedOrigin.pathname !== "/" ||
      parsedOrigin.search.length > 0 ||
      parsedOrigin.hash.length > 0 ||
      parsedOrigin.username.length > 0 ||
      parsedOrigin.password.length > 0 ||
      !/^[a-z0-9_-]{1,128}$/i.test(controllerId)
    ) {
      throw new Error("Omada External Portal endpoint settings are invalid.");
    }
    this.baseUrl = `${parsedOrigin.origin}/${encodeURIComponent(controllerId)}/api/v2/hotspot`;
    this.operatorName = operator.name;
    this.operatorPassword = operator.password;
    this.transport = transport;
    this.now = now;
  }

  async authorize(
    context: OmadaPortalContext,
    policy: {
      expiresAt: Date;
      speedLimitMbps: number | null;
      dataLimitMb: number | null;
    },
  ) {
    if (!Number.isFinite(policy.expiresAt.getTime()) || policy.expiresAt.getTime() <= this.now()) {
      throw new Error("Guest access entitlement has expired.");
    }
    const loginResponse = await this.transport(`${this.baseUrl}/login`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ name: this.operatorName, password: this.operatorPassword }),
    });
    const loginPayload: unknown = await loginResponse.json().catch(() => null);
    const token = csrfToken(loginPayload);
    const cookie = sessionCookies(loginResponse);
    if (
      !loginResponse.ok ||
      !controllerSucceeded(loginPayload) ||
      token === null ||
      cookie === ""
    ) {
      throw new Error("Omada hotspot login failed.");
    }

    // Omada adds this duration to its current time. An epoch timestamp grants decades of access.
    // Recompute after login so retries and login latency never restart the package duration.
    const remainingMs = Math.floor(policy.expiresAt.getTime() - this.now());
    if (remainingMs <= 0) throw new Error("Guest access entitlement has expired.");
    const authorizeResponse = await this.transport(`${this.baseUrl}/extPortal/auth`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Cookie: cookie,
        "Csrf-Token": token,
      },
      body: JSON.stringify({
        clientMac: context.clientMac.replaceAll(":", "-"),
        clientIp: context.clientIp,
        apMac: context.apMac.replaceAll(":", "-"),
        ssidName: context.ssidName,
        radioId: context.radioId,
        time: remainingMs,
        ...(policy.speedLimitMbps === null
          ? {}
          : {
              downloadRateLimitKbps: policy.speedLimitMbps * 1000,
              uploadRateLimitKbps: policy.speedLimitMbps * 1000,
            }),
        ...(policy.dataLimitMb === null
          ? {}
          : { totalTrafficLimitBytes: policy.dataLimitMb * 1_000_000 }),
        authType: 4,
        originUrl: "",
      }),
    });
    const authorizePayload: unknown = await authorizeResponse.json().catch(() => null);
    if (!authorizeResponse.ok || !controllerSucceeded(authorizePayload)) {
      throw new Error("Omada did not confirm guest access.");
    }
    return `${context.siteId}:${context.apMac}:${context.clientMac}`;
  }
}

import { randomBytes } from "node:crypto";
import { controllerFetch } from "./controller-http.ts";
import { controllerInformHost } from "./registration.ts";

type Row = Record<string, unknown>;
type Transport = typeof controllerFetch;
type Config = { origin: string; controllerId: string; clientId: string; clientSecret: string };
function object(value: unknown): Row | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Row)
    : null;
}
function text(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}
function rows(value: unknown): Row[] {
  const list = Array.isArray(value) ? value : object(value)?.data;
  if (!Array.isArray(list))
    throw new OmadaError(null, "The controller returned an unsupported list format.");
  return list.flatMap((v) => {
    const row = object(v);
    return row === null ? [] : [row];
  });
}
function id(value: string) {
  if (!/^[a-z0-9_-]{1,128}$/i.test(value))
    throw new OmadaError(null, "Invalid controller identifier.");
  return encodeURIComponent(value);
}
function mac(value: string) {
  const normalized = value.toUpperCase().replaceAll(":", "-");
  if (!/^([A-F0-9]{2}-){5}[A-F0-9]{2}$/.test(normalized))
    throw new OmadaError(null, "Invalid device address.");
  return normalized;
}
export class OmadaError extends Error {
  readonly code: number | null;
  constructor(code: number | null, message: string) {
    super(message);
    this.code = code;
  }
}
export class OmadaWaiting extends Error {}

export class OmadaApi {
  private readonly config: Config;
  private readonly transport: Transport;
  private token: string | null = null;
  constructor(config: Config | null = null, transport: Transport = controllerFetch) {
    const values = config ?? {
      origin: process.env.OMADA_CONTROLLER_ORIGIN ?? "",
      controllerId: process.env.OMADA_CONTROLLER_ID ?? "",
      clientId: process.env.OMADA_CLIENT_ID ?? "",
      clientSecret: process.env.OMADA_CLIENT_SECRET ?? "",
    };
    if (Object.values(values).some((v) => v.length === 0))
      throw new OmadaError(null, "The HashiNet controller API connection is not configured.");
    const url = new URL(values.origin);
    if (
      url.protocol !== "https:" ||
      url.pathname !== "/" ||
      url.search !== "" ||
      url.hash !== "" ||
      url.username !== "" ||
      url.password !== ""
    )
      throw new OmadaError(null, "Configure a controller HTTPS origin without a path.");
    id(values.controllerId);
    this.config = { ...values, origin: url.origin };
    this.transport = transport;
  }
  private async send(path: string, method: string, body: unknown, token: string | null) {
    let response: Response;
    try {
      response = await this.transport(`${this.config.origin}${path}`, {
        method,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          ...(token === null ? {} : { Authorization: `AccessToken=${token}` }),
        },
        ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
      });
    } catch {
      throw new OmadaError(null, "The controller could not be reached over trusted HTTPS.");
    }
    const payload = object(await response.json().catch(() => null));
    const code = typeof payload?.errorCode === "number" ? payload.errorCode : null;
    if (!response.ok || code !== 0) {
      const operation = path.includes("/authorize/token")
        ? "API authentication"
        : path.endsWith("/start-adopt") || path.endsWith("/adopt-result")
          ? "AP adoption"
          : "the requested operation";
      throw new OmadaError(
        code,
        `The controller did not accept ${operation}${code === null ? "" : ` (code ${code})`}.`,
      );
    }
    return payload?.result ?? null;
  }
  private async request(
    path: string,
    method = "GET",
    body: unknown = null,
    version = 1,
  ): Promise<unknown> {
    if (this.token === null) {
      const auth = object(
        await this.send(
          "/openapi/authorize/token?grant_type=client_credentials",
          "POST",
          {
            omadacId: this.config.controllerId,
            client_id: this.config.clientId,
            client_secret: this.config.clientSecret,
          },
          null,
        ),
      );
      this.token = text(auth?.accessToken);
      if (this.token === null)
        throw new OmadaError(null, "Controller API credentials were rejected.");
    }
    return this.send(
      `/openapi/v${version}/${id(this.config.controllerId)}${path}`,
      method,
      body,
      this.token,
    );
  }
  async listSites(searchKey = "") {
    return rows(
      await this.request(`/sites?page=1&pageSize=1000&searchKey=${encodeURIComponent(searchKey)}`),
    );
  }
  async ensureDeviceManagementHost(host: string) {
    if (controllerInformHost(host) === null)
      throw new OmadaError(null, "Configure a valid device-reachable controller host.");
    const path = "/controller/setting/general";
    const read = async () => object(object(await this.request(path))?.deviceManage);
    const matches = (settings: Row | null) =>
      settings?.deviceHostEnable === true && settings.deviceHost === host;
    if (matches(await read())) return;
    await this.request(path, "PATCH", {
      deviceManage: { deviceHostEnable: true, deviceHost: host },
    });
    if (!matches(await read()))
      throw new OmadaError(null, "The controller did not confirm its device management address.");
  }
  async siteInformUrl(siteId: string, expectedHost: string) {
    const result = object(await this.request(`/sites/${id(siteId)}/url`));
    const value = text(result?.siteUrl);
    if (value === null || value.length > 2048)
      throw new OmadaError(null, "The controller did not supply this account's Inform URL.");
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new OmadaError(null, "The controller returned an unsupported Inform URL.");
    }
    if (
      !["omada:", "https:", "http:"].includes(url.protocol) ||
      url.hostname !== expectedHost ||
      url.username !== "" ||
      url.password !== ""
    )
      throw new OmadaError(
        null,
        "The controller's advertised address does not match HashiNet's configured device host. Contact support.",
      );
    return value;
  }
  async ensureSite(accountId: string, username: string, password: string) {
    const name = `HashiNet-${accountId}`;
    const find = async () => (await this.listSites(name)).filter((s) => s.name === name);
    let sites = await find();
    if (sites.length > 1) throw new OmadaError(null, "Controller site mapping is ambiguous.");
    if (sites.length === 0) {
      const supplied = await this.request("/scenarios");
      const scenarios = Array.isArray(supplied)
        ? supplied.filter((v): v is string => typeof v === "string")
        : [];
      const scenario = scenarios.find((value) => value === "Others") ?? scenarios[0] ?? null;
      if (scenario === null)
        throw new OmadaError(null, "No supported controller site scenario is available.");
      await this.request("/sites", "POST", {
        name,
        type: 0,
        region: "Tanzania",
        timeZone: "Africa/Nairobi",
        scenario,
        deviceAccountSetting: { username, password },
      });
      sites = await find();
    }
    const siteId = text(sites[0]?.siteId);
    if (siteId === null || sites.length !== 1)
      throw new OmadaWaiting("The controller site is awaiting confirmation.");
    return siteId;
  }
  async devices(siteId: string) {
    const result: Row[] = [];
    for (let page = 1; page <= 100; page += 1) {
      const batch = rows(
        await this.request(`/sites/${id(siteId)}/devices?page=${page}&pageSize=1000`),
      );
      result.push(...batch);
      if (batch.length < 1000) return result;
    }
    throw new OmadaError(null, "Controller pagination exceeded its limit.");
  }
  async startAdoption(siteId: string, deviceMac: string, username: string, password: string) {
    if (username.length < 1 || username.length > 64 || password.length < 1 || password.length > 64)
      throw new OmadaError(null, "Enter the AP's admin username and password.");
    await this.request(`/sites/${id(siteId)}/devices/${mac(deviceMac)}/start-adopt`, "POST", {
      username,
      password,
    });
  }
  async adoptionResult(siteId: string, deviceMac: string): Promise<number | null> {
    const result = object(
      await this.request(`/sites/${id(siteId)}/devices/${mac(deviceMac)}/adopt-result`),
    );
    const address = text(result?.deviceMac);
    if (address === null || mac(address) !== mac(deviceMac))
      throw new OmadaError(
        null,
        "The controller did not confirm the adoption result's device identity.",
      );
    return typeof result?.adoptErrorCode === "number" ? result.adoptErrorCode : null;
  }
  async ownedDevice(siteId: string, serialNumber: string, confirmedMac: string | null) {
    if (confirmedMac === null) return null;
    const expected = mac(confirmedMac);
    const matches = (await this.devices(siteId)).filter((device) => {
      const address = text(device.mac);
      return device.status !== 2 && address !== null && mac(address) === expected;
    });
    if (matches.length > 1) throw new OmadaError(null, "Controller device mapping is ambiguous.");
    const device = matches[0] ?? null;
    if (device === null) return null;
    const serial = text(device.sn)?.trim().toUpperCase() ?? null;
    if (serial !== null && serial !== serialNumber)
      throw new OmadaError(
        null,
        "The controller reported a different AP serial number. Review the device before configuring WiFi.",
      );
    if (typeof device.site === "string" && device.site !== siteId)
      throw new OmadaError(null, "The AP is no longer assigned to this account's controller site.");
    return device;
  }
  async ensureOperator(siteId: string, name: string, password: string) {
    const path = `/sites/${id(siteId)}/hotspot/operators`;
    const existing = rows(await this.request(`${path}?page=1&pageSize=1000`)).find(
      (o) => o.name === name,
    );
    const body = {
      name,
      password,
      operatorRoleType: 0,
      selectedSites: [siteId],
      note: "HashiNet external portal",
    };
    if (existing) {
      const operatorId = text(existing.id);
      if (operatorId === null) throw new OmadaError(null, "Unsupported hotspot operator response.");
      return operatorId;
    }
    await this.request(path, "POST", body);
    const operatorId = text(
      rows(await this.request(`${path}?page=1&pageSize=1000`)).find((o) => o.name === name)?.id,
    );
    if (operatorId === null)
      throw new OmadaWaiting("Hotspot operator creation is awaiting confirmation.");
    return operatorId;
  }
  async prepareGuestWifi(siteId: string, apId: string, ssidName: string, portalUrl: string) {
    const base = `/sites/${id(siteId)}`;
    const groupName = `HashiNet-${apId}`;
    let group = rows(await this.request(`${base}/wireless-network/wlans`)).find(
      (g) => g.name === groupName,
    );
    if (!group) {
      await this.request(`${base}/wireless-network/wlans`, "POST", {
        name: groupName,
        clone: false,
      });
      group = rows(await this.request(`${base}/wireless-network/wlans`)).find(
        (g) => g.name === groupName,
      );
    }
    const wlanId = text(group?.wlanId);
    if (wlanId === null) throw new OmadaWaiting("The AP wireless group is awaiting confirmation.");
    const ssidPath = `${base}/wireless-network/wlans/${id(wlanId)}/ssids`;
    const list = async () => rows(await this.request(`${ssidPath}?page=1&pageSize=1000`));
    const initialSsids = await list();
    if (initialSsids.length > 1)
      throw new OmadaError(
        null,
        "The managed AP group contains unexpected SSIDs. Review it before enabling guest access.",
      );
    let ssid: Row | null = initialSsids.find((s) => s.name === ssidName) ?? initialSsids[0] ?? null;
    const basic = {
      name: ssidName,
      band: 1,
      guestNetEnable: true,
      broadcast: true,
      vlanEnable: false,
      mloEnable: false,
      pmfMode: 3,
      enable11r: false,
      hidePwd: true,
    };
    if (!ssid) {
      await this.request(ssidPath, "POST", {
        ...basic,
        deviceType: 1,
        broadcast: false,
        security: 3,
        pskSetting: {
          securityKey: randomBytes(24).toString("base64url"),
          versionPsk: 2,
          encryptionPsk: 3,
          gikRekeyPskEnable: false,
        },
      });
      ssid = (await list()).find((s) => s.name === ssidName) ?? null;
    }
    const ssidId = text(ssid?.ssidId);
    if (ssidId === null) throw new OmadaWaiting("The guest SSID is awaiting confirmation.");
    if (ssid?.security !== 3)
      await this.request(`${ssidPath}/${id(ssidId)}/update-basic-config`, "PATCH", {
        ...basic,
        broadcast: false,
        security: 3,
        pskSetting: {
          securityKey: randomBytes(24).toString("base64url"),
          versionPsk: 2,
          encryptionPsk: 3,
          gikRekeyPskEnable: false,
        },
      });
    const portalName = `HashiNet-${apId}`;
    let portal = rows(await this.request(`${base}/portals`)).find((p) => p.name === portalName);
    const url = new URL(portalUrl);
    const body = {
      name: portalName,
      enable: true,
      ssidList: [ssidId],
      networkList: [],
      authType: 4,
      authTimeout: { customTimeout: 60, customTimeoutUnit: 1 },
      httpsRedirectEnable: false,
      landingPage: 1,
      externalPortal: {
        hostType: 2,
        serverUrlScheme: url.protocol.slice(0, -1),
        serverUrl: `${url.host}${url.pathname}`,
      },
    };
    if (portal) {
      const existingId = text(portal.id);
      if (existingId === null) throw new OmadaError(null, "Invalid portal response.");
      await this.request(`${base}/portal/${id(existingId)}`, "PATCH", body);
    } else await this.request(`${base}/portal`, "POST", body);
    portal = rows(await this.request(`${base}/portals`)).find((p) => p.name === portalName);
    const portalId = text(portal?.id);
    if (portalId === null) throw new OmadaWaiting("The external portal is awaiting confirmation.");
    const detail = object(await this.request(`${base}/portal/${id(portalId)}`));
    const external = object(detail?.externalPortal);
    if (
      detail?.enable !== true ||
      detail.authType !== 4 ||
      !Array.isArray(detail.ssidList) ||
      !detail.ssidList.includes(ssidId) ||
      external?.serverUrl !== body.externalPortal.serverUrl ||
      external.serverUrlScheme !== body.externalPortal.serverUrlScheme
    )
      throw new OmadaError(null, "The controller has not confirmed the external portal policy.");
    const ip = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(url.hostname);
    const policy = ip ? { type: 1, ip: url.hostname, subnetMask: 32 } : { type: 2, url: url.host };
    await this.request(`${base}/setting/access-control`, "PATCH", {
      preAuthAccessEnable: true,
      preAuthAccessPolicies: [policy],
      freeAuthClientEnable: false,
      freeAuthClientPolicies: [],
    });
    const access = object(await this.request(`${base}/setting/access-control`));
    const policies = Array.isArray(access?.preAuthAccessPolicies)
      ? access.preAuthAccessPolicies
      : [];
    const confirmedPolicy = object(policies[0]);
    const exactPolicy =
      policies.length === 1 &&
      (ip
        ? confirmedPolicy?.type === 1 &&
          confirmedPolicy.ip === url.hostname &&
          confirmedPolicy.subnetMask === 32
        : confirmedPolicy?.type === 2 && confirmedPolicy.url === url.host);
    if (
      access?.freeAuthClientEnable !== false ||
      access.preAuthAccessEnable !== true ||
      !exactPolicy
    )
      throw new OmadaError(null, "The controller has not confirmed restricted guest access.");
    await this.request(`${ssidPath}/${id(ssidId)}/update-basic-config`, "PATCH", {
      ...basic,
      security: 0,
    });
    const applied = (await list()).find((s) => s.ssidId === ssidId);
    if (applied?.guestNetEnable !== true || applied.security !== 0 || applied.broadcast !== true)
      throw new OmadaWaiting("Guest SSID configuration is awaiting confirmation.");
    return { wlanId, ssidId, portalId };
  }
  async configureGuestWifi(
    siteId: string,
    apMac: string,
    apId: string,
    ssidName: string,
    portalUrl: string,
  ) {
    const { wlanId, ssidId, portalId } = await this.prepareGuestWifi(
      siteId,
      apId,
      ssidName,
      portalUrl,
    );
    const base = `/sites/${id(siteId)}`;
    const assigned = async () => {
      const data = object(await this.request(`${base}/aps/${mac(apMac)}/override`, "GET", null, 2));
      return (
        Array.isArray(data?.ssidOverrides) &&
        data.ssidOverrides.some((v) => object(v)?.ssidId === ssidId)
      );
    };
    if (!(await assigned()))
      await this.request(`${base}/aps/${mac(apMac)}/wlan-group`, "PATCH", { wlanGroupId: wlanId });
    if (!(await assigned())) throw new OmadaWaiting("The AP is applying its guest wireless group.");
    return { wlanId, ssidId, portalId };
  }
  async firmware(siteId: string, deviceMac: string) {
    const value = object(
      await this.request(`/sites/${id(siteId)}/devices/${mac(deviceMac)}/latest-firmware-info`),
    );
    return {
      current: text(value?.curFwVer),
      latest: text(value?.lastFwVer),
      notes: text(value?.fwReleaseLog),
    };
  }
  async upgrade(siteId: string, deviceMac: string) {
    await this.request(
      `/sites/${id(siteId)}/devices/${mac(deviceMac)}/start-online-upgrade`,
      "POST",
    );
  }
  async clients(siteId: string) {
    const result: Row[] = [];
    for (let page = 1; page <= 100; page += 1) {
      const batch = rows(
        await this.request(`/sites/${id(siteId)}/clients?page=${page}&pageSize=1000`),
      );
      result.push(...batch);
      if (batch.length < 1000) return result;
    }
    throw new OmadaError(null, "Controller client pagination exceeded its limit.");
  }

  async unauthorizeGuest(siteId: string, clientMac: string) {
    await this.request(`/sites/${id(siteId)}/hotspot/clients/${mac(clientMac)}/unauth`, "POST");
  }

  async guestAuthorizations(siteId: string) {
    const result: Row[] = [];
    for (let page = 1; page <= 100; page += 1) {
      const batch = rows(
        await this.request(
          `/sites/${id(siteId)}/hotspot/authed-records?page=${page}&pageSize=1000`,
        ),
      );
      if (batch.some((row) => typeof row.mac !== "string" || typeof row.valid !== "boolean"))
        throw new OmadaError(null, "The controller returned unsupported authorization data.");
      result.push(...batch);
      if (batch.length < 1000) return result;
    }
    throw new OmadaError(null, "Controller authorization pagination exceeded its limit.");
  }

  async guestAccessRevoked(
    siteId: string,
    clientMac: string,
    apMac: string,
    ssidName: string | readonly string[],
  ) {
    const normalized = clientMac.replaceAll("-", ":").toUpperCase();
    const records = await this.guestAuthorizations(siteId);
    if (
      records.some(
        (row) =>
          typeof row.mac === "string" &&
          row.mac.replaceAll("-", ":").toUpperCase() === normalized &&
          row.valid === true,
      )
    )
      return false;
    const clients = await this.clients(siteId);
    const client = clients.find(
      (row) =>
        typeof row.mac === "string" && row.mac.replaceAll("-", ":").toUpperCase() === normalized,
    );
    return (
      client?.active === true &&
      client.authStatus === 1 &&
      typeof client.apMac === "string" &&
      client.apMac.replaceAll("-", ":").toUpperCase() ===
        apMac.replaceAll("-", ":").toUpperCase() &&
      typeof client.ssid === "string" &&
      (typeof ssidName === "string" ? client.ssid === ssidName : ssidName.includes(client.ssid))
    );
  }
}

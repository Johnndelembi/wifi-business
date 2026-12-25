import { type OmadaApi, OmadaError, OmadaWaiting } from "./omada-api.ts";
import { stickerMac } from "./registration.ts";

type Api = Pick<OmadaApi, "devices" | "startAdoption" | "adoptionResult">;
type Device = Record<string, unknown>;
export class OmadaAdopting extends OmadaWaiting {}
export class OmadaSetupNeeded extends OmadaWaiting {
  readonly stage: "awaiting_inform" | "needs_mac" | "needs_credentials";
  constructor(stage: "awaiting_inform" | "needs_mac" | "needs_credentials", message: string) {
    super(message);
    this.stage = stage;
  }
}
export type DirectAdoption = {
  serialNumber: string;
  registeredMac: string | null;
  informConfirmed: boolean;
  startedAt: string | null;
  username: string | null;
  password: string | null;
  retryFailed: boolean;
  requireSiteMatch?: boolean;
};

export function checkDeviceSerial(device: Device, serialNumber: string) {
  const serial = typeof device.sn === "string" ? device.sn.trim().toUpperCase() : "";
  if (serial !== "" && serial !== serialNumber)
    throw new OmadaError(
      null,
      "The controller reported a different serial number for this MAC address. Check the sticker details.",
    );
  return serial !== "";
}

/** A retained ownership mapping can identify a reconnect candidate, never authenticate it. */
export function pendingConfirmedDevice(
  devices: Device[],
  siteId: string,
  serialNumber: string,
  confirmedMac: string,
): Device | null {
  const address = stickerMac(confirmedMac);
  if (address === null) throw new OmadaError(null, "The confirmed AP address is invalid.");
  const matches = devices.filter((device) => stickerMac(device.mac) === address);
  if (matches.length > 1) throw new OmadaError(null, "Controller device mapping is ambiguous.");
  const device = matches[0];
  if (device === undefined) return null;
  checkDeviceSerial(device, serialNumber);
  if (
    (typeof device.site === "string" && device.site !== siteId) ||
    device.detailStatus === 26 ||
    device.detailStatus === 27
  )
    throw new OmadaError(null, "The AP is no longer assigned to this account's controller site.");
  return device.status === 2 && device.detailStatus === 20 ? device : null;
}

function failed(code: number | null): OmadaError {
  const explanation =
    code === -39003
      ? "The AP rejected its admin username or password. Enter the login used on the AP's management page."
      : code === -39002 || code === -39005
        ? "The AP did not respond to adoption. Check its power, network and Controller Inform address."
        : "The controller could not confirm AP adoption. Check the AP connection and retry setup.";
  return new OmadaError(code, `${explanation}${code === null ? "" : ` (code ${code})`}`);
}

/** A Pending MAC is only a discovery candidate. Authenticated adoption must establish ownership. */
export async function directAdoption(
  api: Api,
  siteId: string,
  state: DirectAdoption,
  markStarted: (address: string) => Promise<void>,
  now = Date.now(),
): Promise<Device> {
  const registered = stickerMac(state.registeredMac);
  const matches = (await api.devices(siteId)).filter((d) =>
    registered === null
      ? typeof d.sn === "string" && d.sn.trim().toUpperCase() === state.serialNumber
      : stickerMac(d.mac) === registered,
  );
  if (matches.length > 1)
    throw new OmadaError(null, "The controller returned ambiguous AP discovery information.");
  const device = matches[0] ?? null;
  if (device === null && registered === null)
    throw new OmadaSetupNeeded(
      state.informConfirmed ? "needs_mac" : "awaiting_inform",
      state.informConfirmed
        ? "The controller has not reported this serial number. Adding the optional sticker MAC can help identify your AP."
        : "Copy the Controller Inform URL into your AP, save it, then check the connection here.",
    );
  if (device === null)
    throw new OmadaWaiting(
      "Waiting for this AP to contact the controller. Save the displayed Controller Inform address on the AP and keep it powered on.",
    );
  const address = stickerMac(device.mac);
  if (address === null)
    throw new OmadaError(null, "The controller returned an invalid AP address.");
  checkDeviceSerial(device, state.serialNumber);
  if (
    device.detailStatus === 26 ||
    device.detailStatus === 27 ||
    (typeof device.site === "string" &&
      device.site !== siteId &&
      (state.requireSiteMatch === true || device.status !== 2))
  )
    throw new OmadaError(
      null,
      "This AP is managed elsewhere. Release it from its previous controller before connecting it.",
    );
  const adopting = device.detailStatus === 22 || device.detailStatus === 23;
  if (!state.informConfirmed)
    throw new OmadaSetupNeeded(
      "awaiting_inform",
      "The AP was discovered. Confirm that you saved its Controller Inform URL before adoption.",
    );
  if (state.username === null || state.password === null)
    throw new OmadaSetupNeeded(
      "needs_credentials",
      "The AP was found. Enter its current admin login to authenticate adoption. This is the login you use on the AP management page.",
    );
  const start = async () => {
    if (device.status !== 2 || adopting)
      throw new OmadaAdopting(
        "The controller is already processing this AP. Waiting for its adoption result.",
      );
    // Persist before the vendor call. A timeout must resume observation, never duplicate the command.
    await markStarted(address);
    await api.startAdoption(siteId, address, state.username ?? "", state.password ?? "");
    throw new OmadaAdopting(
      "The controller accepted the adoption request. Waiting for authenticated AP confirmation.",
    );
  };
  if (state.startedAt === null) {
    if (device.status !== 2)
      throw new OmadaError(
        null,
        "This AP is already managed without a verified HashiNet registration. Contact support before changing its ownership.",
      );
    return start();
  }
  const code = await api.adoptionResult(siteId, address);
  if (
    code === 0 &&
    device.status !== 2 &&
    !adopting &&
    (state.requireSiteMatch !== true || device.status === 1)
  )
    return device;
  const elapsed = now - new Date(state.startedAt).getTime();
  if (!Number.isFinite(elapsed))
    throw new OmadaError(null, "The stored adoption attempt is invalid. Contact support.");
  if (adopting && elapsed >= 300_000)
    throw new OmadaError(
      null,
      "The controller is still processing this AP after five minutes. Check its connection and controller status before retrying.",
    );
  if (adopting || ((code === -39005 || code === null || code === 0) && elapsed < 120_000))
    throw new OmadaAdopting(
      "The controller is adopting this AP. Waiting for its identity and site connection to be confirmed.",
    );
  if (state.retryFailed && device.status === 2 && code !== null && code !== 0 && !adopting)
    return start();
  throw failed(code);
}

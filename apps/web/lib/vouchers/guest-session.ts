/** getRandomValues is available on local HTTP; randomUUID requires a secure context. */
export function newVoucherSessionToken(
  fill: (bytes: Uint8Array) => Uint8Array = (bytes) => globalThis.crypto.getRandomValues(bytes),
) {
  return Array.from(fill(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function sessionStore(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}
export function readVoucherSession(key: string, store: Storage | null = sessionStore()) {
  try {
    const token = store?.getItem(key) ?? null;
    return token !== null && /^[0-9a-f]{64}$/i.test(token) ? token : null;
  } catch {
    return null;
  }
}
export function saveVoucherSession(
  key: string,
  token: string,
  store: Storage | null = sessionStore(),
) {
  try {
    store?.setItem(key, token);
  } catch {
    /* Keep the in-memory retry token when storage is blocked. */
  }
}
export function removeVoucherSession(key: string, store: Storage | null = sessionStore()) {
  try {
    store?.removeItem(key);
  } catch {
    /* Captive browsers may deny persistent storage. */
  }
}

import { createHash, createHmac, randomInt } from "node:crypto";

export function generateVoucherCode() {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function voucherDigest(accountId: string, code: string) {
  const key = process.env.ENCRYPTION_KEY ?? null;
  if (key === null || key.length < 32) throw new Error("Voucher lookup is not configured.");
  return createHmac("sha256", key).update(`voucher:v1:${accountId}:${code}`).digest("hex");
}

export function sessionTokenHash(token: string) {
  return `\\x${createHash("sha256").update(token).digest("hex")}`;
}

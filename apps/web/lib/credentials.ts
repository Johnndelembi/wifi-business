import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

function secretKey() {
  const secret = process.env.ENCRYPTION_KEY ?? null;
  if (secret === null || secret.length < 32)
    throw new Error("Credential encryption is not configured.");
  return secret;
}

export function sealCredential(value: string) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", scryptSync(secretKey(), salt, 32), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [
    "v1",
    salt.toString("base64url"),
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function openCredential(envelope: string) {
  const [version, saltText = "", ivText = "", tagText = "", ciphertextText = "", extra = ""] =
    envelope.split(".");
  if (version !== "v1" || extra !== "" || envelope.length > 4096)
    throw new Error("Invalid stored credential.");
  const salt = Buffer.from(saltText, "base64url"),
    iv = Buffer.from(ivText, "base64url");
  const tag = Buffer.from(tagText, "base64url"),
    ciphertext = Buffer.from(ciphertextText, "base64url");
  if (salt.length !== 16 || iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0)
    throw new Error("Invalid stored credential.");
  const decipher = createDecipheriv("aes-256-gcm", scryptSync(secretKey(), salt, 32), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

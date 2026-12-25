import { createHmac } from "node:crypto";

const challengePattern = /^[0-9a-f]{64}$/;

export function schedulerProof(challenge: string, secret: string, origin: string): string | null {
  if (secret.length < 32 || !challengePattern.test(challenge) || !origin.startsWith("https://"))
    return null;
  return createHmac("sha256", secret)
    .update(`hashinet-network-scheduler-v1\n${origin}\n${challenge}`, "utf8")
    .digest("hex");
}

export function schedulerProofAllowed(
  origin: string,
  vercelEnvironment: string | undefined,
  explicitOrigin: string | undefined,
): boolean {
  if (!origin.startsWith("https://")) return false;
  if (vercelEnvironment) return vercelEnvironment === "production";
  return explicitOrigin === origin;
}

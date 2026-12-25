import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const appEnvironment = new URL("../apps/web/.env.local", import.meta.url);
const fileOrigin = existsSync(appEnvironment)
  ? parseEnv(readFileSync(appEnvironment, "utf8")).OMADA_CONTROLLER_ORIGIN
  : null;
for (const origin of [process.env.OMADA_CONTROLLER_ORIGIN, fileOrigin]) {
  if (!origin) continue;
  let hostname;
  try {
    hostname = new URL(origin).hostname;
  } catch {
    console.error("Configure a valid controller origin before starting a local controller.");
    process.exit(1);
  }
  if (
    hostname !== "localhost" &&
    !hostname.endsWith(".localhost") &&
    !hostname.startsWith("127.") &&
    hostname !== "[::1]"
  ) {
    console.error(
      "HashiNet uses a remote Omada controller. Keep its local copy stopped and manage the public service on its host.",
    );
    process.exit(1);
  }
}

const args = ["compose", "-f", "infra/omada/compose.yml"];
// Local network settings can contain a private router address and stay outside git.
const localNetwork = ".local/omada-network.json";
if (existsSync(localNetwork)) args.push("-f", localNetwork);
args.push("up", "-d", "hashinet-omada-controller");
const result = spawnSync("docker", args, { stdio: "inherit" });
process.exitCode = result.status ?? 1;

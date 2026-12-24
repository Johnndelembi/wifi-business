import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const args = ["compose", "-f", "infra/omada/compose.yml"];
// Local network settings can contain a private router address and stay outside git.
const localNetwork = ".local/omada-network.json";
if (existsSync(localNetwork)) args.push("-f", localNetwork);
args.push("up", "-d", "hashinet-omada-controller");
const result = spawnSync("docker", args, { stdio: "inherit" });
process.exitCode = result.status ?? 1;

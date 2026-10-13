import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const contractDir = path.join(root, "contracts/soroban/fan-economy-trust");
const manifest = path.join(contractDir, "Cargo.toml");
const targetDir = path.join(contractDir, "target");
const binary = path.join(targetDir, "debug", "fan-economy-trust-harness");

const env = { ...process.env, CARGO_TARGET_DIR: targetDir };
const result = spawnSync(
  "cargo",
  [
    "build",
    "--locked",
    "--manifest-path",
    manifest,
    "--features",
    "testutils",
    "--bin",
    "fan-economy-trust-harness",
  ],
  { cwd: root, env, stdio: "inherit" }
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
if (result.status !== 0) process.exit(result.status ?? 1);
if (!existsSync(binary)) {
  console.error(`harness missing after build: ${binary}`);
  process.exit(1);
}

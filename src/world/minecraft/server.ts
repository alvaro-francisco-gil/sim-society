import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { env, simHome } from "../../env.js";

export const CONTAINER = "sim-society-mc";
const COMPOSE = resolve(import.meta.dirname, "../../../infra/minecraft/compose.yml");

function dataDir(): string {
  const data = join(simHome(), "minecraft");
  mkdirSync(data, { recursive: true });
  return data;
}

function compose(...args: string[]): void {
  const r = spawnSync("docker", ["compose", "-f", COMPOSE, ...args], {
    stdio: "inherit",
    env: { ...process.env, SIM_MINECRAFT_DATA: dataDir() },
  });
  if (r.status !== 0) throw new Error(`docker compose ${args.join(" ")} failed`);
}

export function health(): string {
  const r = spawnSync("docker", ["inspect", "--format", "{{.State.Health.Status}}", CONTAINER], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "absent";
}

export async function up(timeoutMs = 300_000): Promise<void> {
  if (env("MINECRAFT_EULA", "").toUpperCase() !== "TRUE")
    throw new Error("MINECRAFT_EULA is not TRUE in .env: read https://www.minecraft.net/eula and set it if you accept it");
  compose("up", "-d");
  const t0 = Date.now();
  while (health() !== "healthy") {
    if (Date.now() - t0 > timeoutMs) throw new Error(`server not healthy after ${timeoutMs / 1000} s (docker logs ${CONTAINER})`);
    await new Promise((r) => setTimeout(r, 3000));
  }
}

export function down(): void { compose("down"); }

/** A fresh world from the same seed: stop, delete the world folders under SIM_HOME, start. */
export async function reset(): Promise<void> {
  if (health() !== "absent") down();
  const data = dataDir();
  for (const d of ["world", "world_nether", "world_the_end"]) rmSync(join(data, d), { recursive: true, force: true });
  await up();
}

/** Runs a server command (time, gamerule, spreadplayers...) and returns its output. */
export function rcon(command: string): string {
  return execFileSync("docker", ["exec", CONTAINER, "rcon-cli", command], { encoding: "utf8" }).trim();
}

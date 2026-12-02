import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { env, simHome } from "../../env.js";

export const CONTAINER = "sim-society-mc";
const COMPOSE = resolve(import.meta.dirname, "../../../infra/minecraft/compose.yml");
/** Per-player state the server keeps inside the world: position, inventory, stats. */
const PLAYER_STATE = ["playerdata", "stats", "advancements"];

function dataDir(): string {
  const data = join(simHome(), "minecraft");
  mkdirSync(data, { recursive: true });
  return data;
}

const snapshotsDir = () => join(simHome(), "snapshots");
const snapshotDir = (name: string) => {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`snapshot names are lower-case letters, digits and -: ${name}`);
  return join(snapshotsDir(), name);
};

const IMAGE = "itzg/minecraft-server:java21";

/** World files belong to the container's user (Docker remaps uids on this machine), so they
 *  are copied and deleted from inside a throwaway container, never from the host. */
function inContainer(script: string, ...args: string[]): string {
  mkdirSync(snapshotsDir(), { recursive: true });
  const r = spawnSync("docker", ["run", "--rm", "--entrypoint", "sh",
    "-v", `${dataDir()}:/data`, "-v", `${snapshotsDir()}:/snapshots`, IMAGE, "-c", script, "sh", ...args], { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
  if (r.status !== 0) throw new Error(`world file operation failed: ${script}`);
  return r.stdout.trim();
}

function compose(...args: string[]): void {
  const r = spawnSync("docker", ["compose", "--progress", "quiet", "-f", COMPOSE, ...args], {
    stdio: ["ignore", "ignore", "inherit"],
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
    await new Promise((r) => setTimeout(r, 2000));
  }
}

export function down(): void {
  if (health() !== "absent") compose("down");
}

/** A fresh world from the same seed: stop, delete the world folders under SIM_HOME, start. */
export async function reset(): Promise<void> {
  down();
  inContainer("rm -rf /data/world /data/world_nether /data/world_the_end");
  await up();
}

/** Runs a server command (time, gamerule, spreadplayers...) and returns its output. */
export function rcon(command: string): string {
  return execFileSync("docker", ["exec", CONTAINER, "rcon-cli", command], { encoding: "utf8" }).trim();
}

/**
 * Saves the current world as a named snapshot. A plain snapshot drops every player's state;
 * a *staged* one keeps it (where each agent stands, with what), so agents rejoin exactly
 * there: `stagedFor` names the scenario it was staged for.
 */
export async function snapshot(name: string, stagedFor?: string): Promise<string> {
  const dest = snapshotDir(name);
  if (existsSync(dest)) throw new Error(`snapshot ${name} exists; delete ${dest} first`);
  const wasUp = health() === "healthy";
  if (wasUp) rcon("save-all flush");
  down();
  const drop = stagedFor ? "" : PLAYER_STATE.join(" ");
  const mark = stagedFor ? ` && printf %s "$2" > STAGED` : "";
  inContainer(`cp -a /data/world "/snapshots/$1" && cd "/snapshots/$1" && rm -rf session.lock ${drop}${mark}`, name, stagedFor ?? "");
  if (wasUp) await up();
  return snapshotHash(name);
}

/** The scenario a snapshot was staged for, or undefined for a plain snapshot. */
export function stagedFor(name: string): string | undefined {
  return inContainer('cat "/snapshots/$1/STAGED" 2>/dev/null || true', name) || undefined;
}

/** Replaces the world with a snapshot and starts the server: every run from it begins identical. */
export async function restore(name: string): Promise<string> {
  const src = snapshotDir(name);
  if (!existsSync(src)) throw new Error(`no snapshot ${name} (pnpm mc:snapshot ${name})`);
  down();
  inContainer('rm -rf /data/world && cp -a "/snapshots/$1" /data/world', name);
  await up();
  return snapshotHash(name);
}

export function listSnapshots(): string[] {
  return existsSync(snapshotsDir()) ? readdirSync(snapshotsDir()).sort() : [];
}

/** A content hash of a snapshot, written into each run's manifest. */
export function snapshotHash(name: string): string {
  snapshotDir(name);
  return inContainer('cd "/snapshots/$1" && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-16', name);
}

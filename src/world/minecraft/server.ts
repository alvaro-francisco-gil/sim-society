import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { env, simHome } from "../../env.js";
import { waitForRam } from "./ram.js";
import { closeRcon, rconCommand } from "./rcon.js";
import { here } from "./which.js";

const COMPOSE = resolve(import.meta.dirname, "../../../infra/minecraft/compose.yml");
/** Per-player state the server keeps inside the world: position, inventory, stats. */
const PLAYER_STATE = ["playerdata", "stats", "advancements"];

function dataDir(): string {
  const { data } = here();
  mkdirSync(data, { recursive: true });
  return data;
}

const snapshotsDir = () => join(simHome(), "snapshots");
/** The pictures of the roles' skins (institution.skins): downloaded by hand, never committed, like the schematics. */
export function skinsDir(): string {
  const d = join(simHome(), "skins");
  mkdirSync(d, { recursive: true });
  return d;
}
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

/** The student kit, our Paper plugin (infra/minecraft/plugin), as the server loads it. */
const KIT = resolve(import.meta.dirname, "../../../infra/minecraft/plugin");
const KIT_JAR = join(KIT, "target", "sim-kit.jar");

/** The newest change to the plugin's sources, in ms. */
function kitSourcesTime(dir = KIT): number {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "target") continue;
    const p = join(dir, e.name);
    t = Math.max(t, e.isDirectory() ? kitSourcesTime(p) : statSync(p).mtimeMs);
  }
  return t;
}

/** Builds the kit's jar when it is missing or older than its sources (Java 21 and Maven, from `mise install`). */
export function buildKit(): string {
  if (existsSync(KIT_JAR) && statSync(KIT_JAR).mtimeMs >= kitSourcesTime()) return KIT_JAR;
  const r = spawnSync("mvn", ["-q", "-B", "package"], { cwd: KIT, stdio: ["ignore", "inherit", "inherit"] });
  if (r.error || r.status !== 0) throw new Error(`could not build the student kit (infra/minecraft/plugin): ${r.error?.message ?? `mvn exited ${r.status}`}; Java 21 and Maven come with \`mise install\``);
  return KIT_JAR;
}

function compose(...args: string[]): void {
  const w = here();
  const r = spawnSync("docker", ["compose", "--progress", "quiet", ...(w.project ? ["-p", w.project] : []), "-f", COMPOSE, ...args], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, SIM_MINECRAFT_DATA: dataDir(), SIM_KIT_JAR: KIT_JAR, SIM_SKINS: skinsDir(),
      SIM_MC_CONTAINER: w.container, MINECRAFT_PORT: String(w.port), MINECRAFT_RCON_PORT: String(w.rconPort), SIM_KIT_PACK_PORT: String(w.packPort) },
  });
  if (r.status !== 0) throw new Error(`docker compose ${args.join(" ")} failed`);
}

/**
 * Bukkit refuses a second login from one address within 4 s (bukkit.yml, connection-throttle), and every
 * agent comes from the same Docker gateway, 500 ms apart: off, as in vanilla. Before the first start the
 * file holds only this; Paper adds its defaults around it.
 */
function unthrottle(): void {
  inContainer(`f=/data/bukkit.yml; if [ -f $f ]; then sed -i 's/^\\( *connection-throttle:\\).*/\\1 -1/' $f; else printf 'settings:\\n  connection-throttle: -1\\n' > $f; fi`);
}

export function health(): string {
  const r = spawnSync("docker", ["inspect", "--format", "{{.State.Health.Status}}", here().container], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "absent";
}

export async function up(timeoutMs = 300_000): Promise<void> {
  if (env("MINECRAFT_EULA", "").toUpperCase() !== "TRUE")
    throw new Error("MINECRAFT_EULA is not TRUE in .env: read https://www.minecraft.net/eula and set it if you accept it");
  buildKit();
  unthrottle();
  if (health() !== "healthy") waitForRam();
  compose("up", "-d");
  const t0 = Date.now();
  while (health() !== "healthy") {
    if (Date.now() - t0 > timeoutMs) throw new Error(`server not healthy after ${timeoutMs / 1000} s (docker logs ${here().container})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

export function down(): void {
  closeRcon(here().container);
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
  const { container, rconPort } = here();
  return rconCommand(container, rconPort, command);
}

/** What a staged snapshot was staged for: the scenario, and the centre its agents were placed around. */
export interface Staging { scenario: string; center?: { x: number; z: number } }

/**
 * Saves the current world as a named snapshot. A plain snapshot drops every player's state;
 * a *staged* one keeps it (where each agent stands, with what), so agents rejoin exactly
 * there, and records the staging (`stagedFor`).
 */
export async function snapshot(name: string, staged?: Staging): Promise<string> {
  const dest = snapshotDir(name);
  if (existsSync(dest)) throw new Error(`snapshot ${name} exists; drop it first (pnpm mc:drop ${name})`);
  const wasUp = health() === "healthy";
  if (wasUp) rcon("save-all flush");
  down();
  const drop = staged ? "" : PLAYER_STATE.join(" ");
  const mark = staged ? ` && printf %s "$2" > STAGED${staged.center ? ` && printf %s "$3" > CENTER` : ""}` : "";
  inContainer(`cp -a /data/world "/snapshots/$1" && cd "/snapshots/$1" && rm -rf session.lock ${drop}${mark}`,
    name, staged?.scenario ?? "", staged?.center ? `${staged.center.x} ${staged.center.z}` : "");
  if (wasUp) await up();
  return snapshotHash(name);
}

/** What a snapshot was staged for, or undefined for a plain snapshot. */
export function stagedFor(name: string): Staging | undefined {
  const [scenario, center] = inContainer('cat "/snapshots/$1/STAGED" 2>/dev/null; echo; cat "/snapshots/$1/CENTER" 2>/dev/null || true', name).split("\n");
  if (!scenario) return undefined;
  const [x, z] = (center ?? "").split(" ").map(Number);
  return { scenario, ...(center ? { center: { x, z } } : {}) };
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

/** Deletes a snapshot (its files belong to the container's user, so from inside a container). */
export function dropSnapshot(name: string): void {
  snapshotDir(name);
  inContainer('rm -rf "/snapshots/$1"', name);
}

export function listSnapshots(): string[] {
  return existsSync(snapshotsDir()) ? readdirSync(snapshotsDir()).sort() : [];
}

/** A content hash of a snapshot, written into each run's manifest. */
export function snapshotHash(name: string): string {
  snapshotDir(name);
  return inContainer('cd "/snapshots/$1" && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-16', name);
}

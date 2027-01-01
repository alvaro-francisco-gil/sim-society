import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, statfsSync } from "node:fs";
import { join, resolve } from "node:path";
import { env, simHome } from "../../env.js";
import { waitForRam } from "./ram.js";
import { closeRcon, rconCommand } from "./rcon.js";
import { here } from "./which.js";

const COMPOSE = resolve(import.meta.dirname, "../../../infra/minecraft/compose.yml");
/** Per-player state the server keeps inside the world: position, inventory, stats. */
const PLAYER_STATE = ["playerdata", "stats", "advancements"];

/** Who a server is for, and the RAM it is expected to take. People get a wider view and all their memory from the start; agents alone get what they turn out to
 *  need, so that more servers fit beside each other. What the agents see and can do is the same. */
export type For = "people" | "agents";
const SHAPE: Record<For, { gb: number; env: { SIM_MC_FIRST_MEMORY: string; SIM_MC_VIEW: string } }> = {
  people: { gb: 4.5, env: { SIM_MC_FIRST_MEMORY: "3G", SIM_MC_VIEW: "8" } }, // with the Switch's gateway, 1 GB
  agents: { gb: 2, env: { SIM_MC_FIRST_MEMORY: "768M", SIM_MC_VIEW: "6" } }, // 1.2 to 1.6 GB seen, up to the campus (2026-12-29)
};

const made = (dir: string): string => { mkdirSync(dir, { recursive: true }); return dir; };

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
  const r = spawnSync("docker", containerRun(script, args), { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
  if (r.status !== 0) throw new Error(`world file operation failed: ${script}`);
  return r.stdout.trim();
}

function containerRun(script: string, args: string[]): string[] {
  return ["run", "--rm", "--entrypoint", "sh", "-v", `${made(here().live)}:/data`, "-v", `${made(here().data)}:/disk`, "-v", `${made(snapshotsDir())}:/snapshots`, IMAGE, "-c", script, "sh", ...args];
}

const loaded = () => existsSync(join(here().live, ".loaded"));

/**
 * The server's files are in memory while it is up: it reads and writes them on its main thread, and this PC's disk can hold a
 * write for seconds, which freezes the game for everyone in it (docs/playing-the-features.md, "Lag on a Switch").
 * They come from the disk before a start and go back when the server is taken down; what must last is a snapshot.
 */
function load(): void {
  if (loaded()) return;
  const { bavail, bsize } = statfsSync(made(here().live));
  if (bavail * bsize < 1e9) throw new Error(`less than 1 GB is free in ${here().live}, where the world is while the server is up: free some, or name another folder in SIM_LIVE`);
  inContainer("rsync -a --delete /disk/ /data/ && touch /data/.loaded");
}

/** The files as they are, onto the disk. */
function store(): void {
  inContainer("rsync -a --delete --delay-updates --exclude=/.loaded /data/ /disk/");
}

/** Puts a running server's world on the disk without stopping it, so that people's session outlasts this PC's. */
export function keep(): void {
  rcon("save-off");
  try { rcon("save-all flush"); store(); } finally { rcon("save-on"); }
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

function compose(args: string[], who: For = "agents"): void {
  const w = here();
  const r = spawnSync("docker", ["compose", "--progress", "quiet", ...(w.project ? ["-p", w.project] : []), "-f", COMPOSE, ...args], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, ...SHAPE[who].env, SIM_MINECRAFT_DATA: made(w.live), SIM_KIT_JAR: KIT_JAR, SIM_SKINS: skinsDir(),
      SIM_MC_CONTAINER: w.container, MINECRAFT_PORT: String(w.port), MINECRAFT_RCON_PORT: String(w.rconPort), SIM_KIT_PACK_PORT: String(w.packPort) },
  });
  if (r.status !== 0) throw new Error(`docker compose ${args.join(" ")} failed`);
}

/**
 * Bukkit refuses a second login from one address within 4 s (bukkit.yml, connection-throttle), and every
 * agent comes from the same Docker gateway, 500 ms apart: off, as in vanilla. Before the first start the
 * file holds only this; Paper adds its defaults around it. And a tick that takes over 2 s has Paper write down what
 * every thread was doing (its default is 10 s), so that a freeze says its own cause; from the second start on.
 */
function settle(): void {
  inContainer(`f=/data/bukkit.yml; if [ -f $f ]; then sed -i 's/^\\( *connection-throttle:\\).*/\\1 -1/' $f; else printf 'settings:\\n  connection-throttle: -1\\n' > $f; fi;
    g=/data/config/paper-global.yml; if [ -f $g ]; then sed -i 's/^\\( *early-warning-delay:\\).*/\\1 2000/; s/^\\( *early-warning-every:\\).*/\\1 2000/' $g; fi`);
}

export function health(): string {
  const r = spawnSync("docker", ["inspect", "--format", "{{.State.Health.Status}}", here().container], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "absent";
}

/** Starts the server, or restarts it when it is up for the others (`who`). */
export async function up(who: For = "agents", timeoutMs = 300_000): Promise<void> {
  if (env("MINECRAFT_EULA", "").toUpperCase() !== "TRUE")
    throw new Error("MINECRAFT_EULA is not TRUE in .env: read https://www.minecraft.net/eula and set it if you accept it");
  buildKit();
  if (health() !== "healthy") waitForRam(SHAPE[who].gb);
  load();
  settle();
  compose(["up", "-d"], who);
  const t0 = Date.now();
  while (health() !== "healthy") {
    if (Date.now() - t0 > timeoutMs) throw new Error(`server not healthy after ${timeoutMs / 1000} s (docker logs ${here().container})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

function stop(): void {
  closeRcon(here().container);
  if (health() !== "absent") compose(["down"]);
}

/** Stops the server, puts its files on the disk and gives the memory back. */
export function down(): void {
  stop();
  if (!loaded()) return;
  store();
  inContainer("find /data -mindepth 1 -delete");
}

/** A fresh world from the same seed: stop, delete the world folders under SIM_HOME, start. */
export async function reset(): Promise<void> {
  stop();
  load();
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
 * there, and records the staging (`stagedFor`). The server comes back up afterwards, unless `leaveDown`: its memory is
 * then free, and nothing that follows waits for it.
 */
export async function snapshot(name: string, staged?: Staging, leaveDown = false): Promise<string> {
  const dest = snapshotDir(name);
  if (existsSync(dest)) throw new Error(`snapshot ${name} exists; drop it first (pnpm mc:drop ${name})`);
  const wasUp = health() === "healthy";
  if (wasUp) rcon("save-all flush");
  stop();
  load();
  inContainer(...copyWorld(name, staged));
  if (wasUp && !leaveDown) await up();
  return snapshotHash(name);
}

/** The script that copies the world into a snapshot, and its arguments. */
function copyWorld(name: string, staged?: Staging): [string, ...string[]] {
  const drop = staged ? "" : PLAYER_STATE.join(" ");
  const mark = staged ? ` && printf %s "$2" > STAGED${staged.center ? ` && printf %s "$3" > CENTER` : ""}` : "";
  return [`cp -a /data/world "/snapshots/$1" && cd "/snapshots/$1" && rm -rf session.lock ${drop}${mark}`,
    name, staged?.scenario ?? "", staged?.center ? `${staged.center.x} ${staged.center.z}` : ""];
}

/** A staged snapshot of the world while people play in it: nobody is sent off, and the copying holds nobody up. */
export async function snapshotLive(name: string, staged: Staging): Promise<void> {
  if (existsSync(snapshotDir(name))) throw new Error(`snapshot ${name} exists; drop it first (pnpm mc:drop ${name})`);
  const [script, ...args] = copyWorld(name, staged);
  rcon("save-off");
  try {
    rcon("save-all flush");
    await new Promise<void>((ok, no) => {
      const p = spawn("docker", containerRun(script, args), { stdio: ["ignore", "ignore", "inherit"] });
      p.once("error", no);
      p.once("exit", (code) => (code === 0 ? ok() : no(new Error(`the world was not copied to ${name}`))));
    });
  } finally { rcon("save-on"); }
}

/** What a snapshot was staged for, or undefined for a plain snapshot. */
export function stagedFor(name: string): Staging | undefined {
  const [scenario, center] = inContainer('cat "/snapshots/$1/STAGED" 2>/dev/null; echo; cat "/snapshots/$1/CENTER" 2>/dev/null || true', name).split("\n");
  if (!scenario) return undefined;
  const [x, z] = (center ?? "").split(" ").map(Number);
  return { scenario, ...(center ? { center: { x, z } } : {}) };
}

/** Replaces the world with a snapshot and starts the server: every run from it begins identical. */
export async function restore(name: string, who: For = "agents"): Promise<string> {
  const src = snapshotDir(name);
  if (!existsSync(src)) throw new Error(`no snapshot ${name} (pnpm mc:snapshot ${name})`);
  stop();
  load();
  inContainer('rm -rf /data/world && cp -a "/snapshots/$1" /data/world', name);
  await up(who);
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

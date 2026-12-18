/**
 * The play world (infra/minecraft/play.compose.yml): a lasting world for people, apart from the
 * research server. Its world lives in PLAY_HOME, not SIM_HOME, because SIM_HOME is a cache.
 * Guide: docs/playing.md.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { env, loadEnv } from "../../env.js";

const COMPOSE = resolve(import.meta.dirname, "../../../infra/minecraft/play.compose.yml");
const CONTAINER = "sim-society-play";

const playHome = () => env("PLAY_HOME", "~/.local/share/sim-society/play").replace(/^~(?=\/|$)/, homedir());

function dataDir(): string {
  const data = join(playHome(), "minecraft");
  mkdirSync(data, { recursive: true });
  return data;
}

/** Builds to paste with WorldEdit (`//schem load <name>`): downloaded ones stay here, outside the repo. */
function schematicsDir(): string {
  const dir = join(playHome(), "schematics");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * The world `up` opens. "world" is the friends' survival world, at the research version. Any other
 * name is a creative, peaceful showcase in its own folder: a downloaded save in PLAY_HOME/worlds/<name>
 * is copied in the first time, and with none it starts as a flat world to paste builds into. Showcases
 * run at SHOWCASE_VERSION, so saves from newer releases open (ViaBackwards admits 1.21.1 clients);
 * a world opened there cannot go back to 1.21.1, which is why the friends' world never runs there.
 */
const SHOWCASE_VERSION = "1.21.4";
const FLAT = JSON.stringify({ layers: [{ block: "minecraft:bedrock", height: 1 }, { block: "minecraft:dirt", height: 2 }, { block: "minecraft:grass_block", height: 1 }], biome: "minecraft:plains" });

function worldEnv(level: string): Record<string, string> {
  if (!/^[a-z0-9_-]+$/.test(level)) throw new Error(`world name "${level}": use lowercase letters, digits, - and _`);
  if (level === "world") return { PLAY_LEVEL: level };
  return { PLAY_LEVEL: level, PLAY_LEVEL_TYPE: "minecraft:flat", PLAY_GENERATOR_SETTINGS: FLAT, PLAY_MODE: "creative", PLAY_DIFFICULTY: "peaceful", PLAY_VERSION: SHOWCASE_VERSION, PLAY_SHOWCASE_PLUGINS: ",worldedit:7.4.2" };
}

/** Copies a downloaded save into the server's folder once, as the server's user (see prepareBedrock). */
function importSave(level: string): void {
  const save = join(playHome(), "worlds", level);
  if (level === "world" || !existsSync(join(save, "level.dat"))) return;
  const r = spawnSync("docker", ["run", "--rm", "--user", "1000:1000", "-v", `${save}:/save:ro`, "-v", `${dataDir()}:/data`, "alpine:3", "sh", "-c",
    `[ -e /data/${level}/level.dat ] || { mkdir -p /data/${level} && cp -r /save/. /data/${level}/ && rm -f /data/${level}/session.lock; }`], { stdio: ["ignore", "ignore", "inherit"] });
  if (r.status !== 0) throw new Error(`could not copy ${save} into the server`);
}

let world: Record<string, string> = {};

const BROADCASTER = "https://github.com/MCXboxBroadcast/Broadcaster/releases/latest/download/MCXboxBroadcastExtension.jar";

/**
 * Bedrock's side, set before each start. Geyser takes Bedrock players' Xbox sign-in through
 * Floodgate (it writes the rest of its config itself), and MCXboxBroadcast shows the world in a
 * console's Friends tab, the only way a Switch can reach it. Both follow Bedrock, which a Switch
 * updates on its own, so the broadcaster is fetched again each start; a failed fetch keeps the old one.
 * Written from a container as the server's own user: Docker's user remapping leaves the world's
 * folder unwritable from this machine's user. WorldEdit's folder is made here too, or mounting the
 * schematics inside it would leave it to root.
 */
function prepareBedrock(data: string): void {
  const script = [
    "set -e",
    "mkdir -p /data/plugins/Geyser-Spigot/extensions /data/plugins/WorldEdit",
    "cd /data/plugins/Geyser-Spigot",
    "[ -f config.yml ] || printf 'java:\\n  auth-type: floodgate\\n' > config.yml",
    `if wget -q -O extensions/broadcaster.tmp ${BROADCASTER}; then mv extensions/broadcaster.tmp extensions/MCXboxBroadcastExtension.jar;`,
    "elif [ -f extensions/MCXboxBroadcastExtension.jar ]; then echo 'MCXboxBroadcast not updated: keeping the one there.' >&2;",
    "else echo 'could not fetch MCXboxBroadcast' >&2; exit 1; fi",
    "rm -f extensions/broadcaster.tmp",
  ].join("\n");
  const r = spawnSync("docker", ["run", "--rm", "--user", "1000:1000", "-v", `${data}:/data`, "alpine:3", "sh", "-c", script], { stdio: ["ignore", "ignore", "inherit"] });
  if (r.status !== 0) throw new Error(`preparing Geyser failed (${BROADCASTER})`);
}

/** The broadcaster's sign-in request, if it is waiting for one: a Microsoft account must sign in once. */
function xboxSignIn(): string | undefined {
  const r = spawnSync("docker", ["logs", "--since", "10m", CONTAINER], { encoding: "utf8" });
  const lines = `${r.stdout}${r.stderr}`.split("\n");
  const ask = lines.findLastIndex((l) => l.includes("microsoft.com/link"));
  const done = lines.findLastIndex((l) => /mcxboxbroadcast.*(Creation of Xbox LIVE session was successful|Successfully)/i.test(l));
  return ask > done ? lines[ask].replace(/^.*?To sign in/, "To sign in") : undefined;
}

const tunnel = () => env("PLAYIT_SECRET_KEY", "") !== "";

function compose(...args: string[]): void {
  const r = spawnSync("docker", ["compose", "--progress", "quiet", "-f", COMPOSE, ...(tunnel() ? ["--profile", "tunnel"] : []), ...args], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, ...world, PLAY_DATA: dataDir(), PLAY_SCHEMATICS: schematicsDir() },
  });
  if (r.status !== 0) throw new Error(`docker compose ${args.join(" ")} failed`);
}

function health(): string {
  const r = spawnSync("docker", ["inspect", "--format", "{{.State.Health.Status}}", CONTAINER], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "absent";
}

/** Bedrock gamertags allowed in: Floodgate keeps its own entries, and the start re-syncs the allow-list from PLAY_PLAYERS, so they are added on every start. */
const bedrockPlayers = () => env("PLAY_BEDROCK_PLAYERS", "").split(",").map((s) => s.trim()).filter(Boolean);

const rcon = (command: string) => execFileSync("docker", ["exec", CONTAINER, "rcon-cli", command], { encoding: "utf8" }).trim();

async function up(timeoutMs = 300_000): Promise<void> {
  if (env("MINECRAFT_EULA", "").toUpperCase() !== "TRUE")
    throw new Error("MINECRAFT_EULA is not TRUE in .env: read https://www.minecraft.net/eula and set it if you accept it");
  if (env("PLAY_PLAYERS", "") === "") throw new Error("PLAY_PLAYERS is not set in .env: the Minecraft names allowed in, comma-separated");
  prepareBedrock(dataDir());
  compose("up", "-d");
  const t0 = Date.now();
  while (health() !== "healthy") {
    if (Date.now() - t0 > timeoutMs) throw new Error(`server not healthy after ${timeoutMs / 1000} s (docker logs ${CONTAINER})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

loadEnv();
const port = env("PLAY_PORT", "25566");
const [cmd, level = "world"] = process.argv.slice(2);
try {
  if (cmd === "up") {
    world = worldEnv(level);
    importSave(level);
    await up();
    console.log(`The play world is up on localhost:${port}: ${level === "world" ? "the survival world" : `the "${level}" showcase, creative`}, in ${dataDir()}.`);
    for (const name of bedrockPlayers()) console.log(`Bedrock ${name}: ${rcon(`fwhitelist add ${name}`) || "added"}`);
    console.log(rcon("whitelist list"));
    const signIn = xboxSignIn();
    console.log(signIn
      ? `The Switch's way in needs one Microsoft sign-in (the world's Xbox friend, not your own account):\n  ${signIn}\nThen run pnpm play:status to see it go through.`
      : "A Switch finds it under Play -> Friends, once its account is friends with the world's Xbox account.");
    console.log(tunnel() ? "playit.gg tunnel started: friends use your playit.gg address." : "No PLAYIT_SECRET_KEY in .env: only this machine can join (docs/playing.md).");
  } else if (cmd === "down") {
    if (health() !== "absent") compose("down");
    console.log("The play world is stopped (the world is kept).");
  } else if (cmd === "status") {
    const open = spawnSync("docker", ["inspect", "--format", "{{range .Config.Env}}{{println .}}{{end}}", CONTAINER], { encoding: "utf8" }).stdout?.match(/^LEVEL=(.*)$/m)?.[1];
    console.log(`health: ${health()}${open ? `, world "${open}"` : ""}${health() === "healthy" ? `\n${rcon("list")}` : ""}`);
    const signIn = xboxSignIn();
    if (signIn) console.log(`Xbox broadcaster waiting for its sign-in: ${signIn}`);
  } else { console.error("usage: play-cli up [world] | down | status"); process.exit(2); }
} catch (e) { console.error((e as Error).message); process.exit(1); }

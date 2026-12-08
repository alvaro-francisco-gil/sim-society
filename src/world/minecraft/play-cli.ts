/**
 * The play world (infra/minecraft/play.compose.yml): a lasting world for people, apart from the
 * research server. Its world lives in PLAY_HOME, not SIM_HOME, because SIM_HOME is a cache.
 * Guide: docs/playing.md.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { env, loadEnv } from "../../env.js";

const COMPOSE = resolve(import.meta.dirname, "../../../infra/minecraft/play.compose.yml");
const CONTAINER = "sim-society-play";

function dataDir(): string {
  const home = env("PLAY_HOME", "~/.local/share/sim-society/play").replace(/^~(?=\/|$)/, homedir());
  const data = join(home, "minecraft");
  mkdirSync(data, { recursive: true });
  return data;
}

const tunnel = () => env("PLAYIT_SECRET_KEY", "") !== "";

function compose(...args: string[]): void {
  const r = spawnSync("docker", ["compose", "--progress", "quiet", "-f", COMPOSE, ...(tunnel() ? ["--profile", "tunnel"] : []), ...args], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, PLAY_DATA: dataDir() },
  });
  if (r.status !== 0) throw new Error(`docker compose ${args.join(" ")} failed`);
}

function health(): string {
  const r = spawnSync("docker", ["inspect", "--format", "{{.State.Health.Status}}", CONTAINER], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "absent";
}

const rcon = (command: string) => execFileSync("docker", ["exec", CONTAINER, "rcon-cli", command], { encoding: "utf8" }).trim();

async function up(timeoutMs = 300_000): Promise<void> {
  if (env("MINECRAFT_EULA", "").toUpperCase() !== "TRUE")
    throw new Error("MINECRAFT_EULA is not TRUE in .env: read https://www.minecraft.net/eula and set it if you accept it");
  if (env("PLAY_PLAYERS", "") === "") throw new Error("PLAY_PLAYERS is not set in .env: the Minecraft names allowed in, comma-separated");
  compose("up", "-d");
  const t0 = Date.now();
  while (health() !== "healthy") {
    if (Date.now() - t0 > timeoutMs) throw new Error(`server not healthy after ${timeoutMs / 1000} s (docker logs ${CONTAINER})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

loadEnv();
const port = env("PLAY_PORT", "25566");
const [cmd] = process.argv.slice(2);
try {
  if (cmd === "up") {
    await up();
    console.log(`The play world is up on localhost:${port}, world in ${dataDir()}.`);
    console.log(rcon("whitelist list"));
    console.log(tunnel() ? "playit.gg tunnel started: friends use your playit.gg address." : "No PLAYIT_SECRET_KEY in .env: only this machine can join (docs/playing.md).");
  } else if (cmd === "down") {
    if (health() !== "absent") compose("down");
    console.log("The play world is stopped (the world is kept).");
  } else if (cmd === "status") {
    console.log(`health: ${health()}${health() === "healthy" ? `\n${rcon("list")}` : ""}`);
  } else { console.error("usage: play-cli up | down | status"); process.exit(2); }
} catch (e) { console.error((e as Error).message); process.exit(1); }

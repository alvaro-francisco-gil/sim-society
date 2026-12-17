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

const BROADCASTER = "https://github.com/MCXboxBroadcast/Broadcaster/releases/latest/download/MCXboxBroadcastExtension.jar";

/**
 * Bedrock's side, set before each start. Geyser takes Bedrock players' Xbox sign-in through
 * Floodgate (it writes the rest of its config itself), and MCXboxBroadcast shows the world in a
 * console's Friends tab, the only way a Switch can reach it. Both follow Bedrock, which a Switch
 * updates on its own, so the broadcaster is fetched again each start; a failed fetch keeps the old one.
 * Written from a container as the server's own user: Docker's user remapping leaves the world's
 * folder unwritable from this machine's user.
 */
function prepareBedrock(data: string): void {
  const script = [
    "set -e",
    "mkdir -p /data/plugins/Geyser-Spigot/extensions",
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
    env: { ...process.env, PLAY_DATA: dataDir() },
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
const [cmd] = process.argv.slice(2);
try {
  if (cmd === "up") {
    await up();
    console.log(`The play world is up on localhost:${port}, world in ${dataDir()}.`);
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
    console.log(`health: ${health()}${health() === "healthy" ? `\n${rcon("list")}` : ""}`);
    const signIn = xboxSignIn();
    if (signIn) console.log(`Xbox broadcaster waiting for its sign-in: ${signIn}`);
  } else { console.error("usage: play-cli up | down | status"); process.exit(2); }
} catch (e) { console.error((e as Error).message); process.exit(1); }

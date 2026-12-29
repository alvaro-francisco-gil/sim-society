/**
 * The gateway (infra/minecraft/gateway.compose.yml): how a person on a Nintendo Switch joins a run
 * on the research server. Up only while a run with Bedrock people is open; meanwhile the research
 * server's allow-list holds only that run's agents and people, so nobody else reaches the agents.
 * Guide: docs/playing-the-features.md, "From a Nintendo Switch".
 */
import { execFile, spawnSync } from "node:child_process";
import { createSocket } from "node:dgram";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { env, simHome } from "../../env.js";
import { here } from "./which.js";
import { chatLines, packFiles, zip } from "./bedrock-pack.js";

const COMPOSE = resolve(import.meta.dirname, "../../../infra/minecraft/gateway.compose.yml");
export const GATEWAY = "sim-society-gateway";
const PLAY = "sim-society-play";
const TUNNEL = "sim-society-gateway-tunnel";
/** The play world's tunnel, on the same playit.gg account: when it is up (started by hand), it already carries the Switch. */
const PLAY_TUNNEL = "sim-society-play-tunnel";
const BROADCASTER = "https://github.com/MCXboxBroadcast/Broadcaster/releases/latest/download/MCXboxBroadcastExtension.jar";

/** Floodgate names a Bedrock player by their gamertag behind this prefix; no Java name can start with it. */
export const BEDROCK_PREFIX = ".";
export const isBedrock = (name: string) => name.startsWith(BEDROCK_PREFIX);

/**
 * Velocity's configuration: online mode, so a Java player through the gateway is checked too; no
 * forwarding, so the research server (offline mode) sees each person by name, as it sees the agents.
 */
export function velocityToml(o: { port: number; backend: number }): string {
  return [
    'config-version = "2.7"',
    `bind = "127.0.0.1:${o.port}"`,
    'motd = "<green>sim-society research run"',
    "show-max-players = 16",
    "online-mode = true",
    "force-key-authentication = false",
    'player-info-forwarding-mode = "none"',
    'forwarding-secret-file = "forwarding.secret"',
    "announce-forge = false",
    "kick-existing-players = false",
    'ping-passthrough = "DISABLED"',
    "",
    "[servers]",
    `research = "127.0.0.1:${o.backend}"`,
    'try = ["research"]',
    "",
    "[forced-hosts]",
    "",
    "[advanced]",
    "compression-threshold = 256",
    "login-ratelimit = 0",
    "",
    "[query]",
    "enabled = false",
    "",
  ].join("\n");
}

/** The research server's allow-list for a run: on, and only these names (offline mode: by name). */
export function allowListCommands(current: string[], names: string[]): string[] {
  return [
    ...current.filter((n) => !names.includes(n)).map((n) => `whitelist remove ${n}`),
    ...names.map((n) => `whitelist add ${n}`),
    "whitelist on",
  ];
}

/** This PC's address on the home network, or none without a network. Connecting a UDP socket picks the way out and sends nothing. */
export function homeAddress(): Promise<string | undefined> {
  return new Promise((done) => {
    const s = createSocket("udp4");
    s.once("error", () => { s.close(); done(undefined); });
    s.connect(53, "192.0.2.1", () => { const { address } = s.address(); s.close(); done(address); });
  });
}

/**
 * Geyser's `advertise-addresses` line from `SIM_GATEWAY_ADVERTISE` (comma-separated `host:port`), the addresses the
 * Switch may send its game traffic to: away from home, the playit.gg Bedrock tunnel's UDP address. This PC's `home`
 * address goes first, so that a Switch at home comes straight here and is not offered Docker's and the VPN's addresses.
 * Empty, Geyser offers all this PC's own and its STUN-found public address, which the router drops.
 */
export function advertiseLine(value: string, home?: string): string {
  const away = value.split(",").map((s) => s.trim()).filter(Boolean);
  for (const a of away) if (!/^[\w.\-]+(:\d+)?$|^\[[0-9a-f:]+\](:\d+)?$/i.test(a)) throw new Error(`SIM_GATEWAY_ADVERTISE: not an address: ${a}`);
  const addrs = away.length && home ? [...new Set([home, ...away])] : away;
  return `    advertise-addresses: [${addrs.map((a) => `'${a}'`).join(", ")}]`;
}

/** How a Switch's connection is doing, as Geyser counts it: there and back in ms, what waits to be sent, and what was sent again. */
export interface Connection { player: string; ms: number; queuedBytes: number; resent: number; timeouts: number }

/** Geyser's answers to `geyser nethernet stats` in the gateway's log; the last one for each player. */
export function parseConnections(log: string): Connection[] {
  const UNIT: Record<string, number> = { B: 1, KiB: 1024, MiB: 1024 * 1024 };
  const last = new Map<string, Connection>();
  for (const m of log.matchAll(/(?:^|[\s\]:])([^\]\n:]+): round trip (\d+) ms, queued ([\d.]+) (B|KiB|MiB), retransmitted (\d+), timeouts (\d+)/g)) {
    const player = BEDROCK_PREFIX + m[1].trim().replace(/ /g, "_");
    last.set(player, { player, ms: Number(m[2]), queuedBytes: Math.round(Number(m[3]) * UNIT[m[4]]), resent: Number(m[5]), timeouts: Number(m[6]) });
  }
  return [...last.values()];
}

/** Asks Geyser, on the gateway's console, how each Switch's connection is doing. Waits without holding up the run. */
export async function connections(): Promise<Connection[]> {
  const run = promisify(execFile), since = new Date().toISOString();
  await run("docker", ["exec", GATEWAY, "sh", "-c", "echo 'geyser nethernet stats' > /tmp/console"], { timeout: 10_000 });
  await new Promise((r) => setTimeout(r, 1000));
  const { stdout, stderr } = await run("docker", ["logs", "--since", since, GATEWAY], { timeout: 10_000 });
  return parseConnections(stdout + stderr);
}

/** The names in `whitelist list`: "There are 2 whitelisted player(s): Ana, .Pow" or "There are no whitelisted players". */
export function parseAllowList(out: string): string[] {
  const i = out.indexOf(":");
  return i < 0 ? [] : out.slice(i + 1).split(",").map((s) => s.trim()).filter(Boolean);
}

const container = (name: string) => spawnSync("docker", ["inspect", "--format", "{{.State.Status}}", name], { encoding: "utf8" }).stdout?.trim() ?? "";
export const gatewayRunning = () => container(GATEWAY) === "running";

/** The research server the gateway leads to, by the label it was started with: there is one gateway, as there is one Xbox
 *  account, and a run on another server leaves it alone. Undefined when there is none. */
function gatewayOf(): number | undefined {
  if (container(GATEWAY) === "") return undefined;
  const label = spawnSync("docker", ["inspect", "--format", '{{index .Config.Labels "sim.server"}}', GATEWAY], { encoding: "utf8" }).stdout?.trim();
  return Number(label) || 1;
}

/** The play world's broadcaster folder, under its data. */
const XBOX = "minecraft/plugins/Geyser-Spigot/extensions/mcxboxbroadcast";

function dirs(): { data: string; play: string; xbox: string; pack: string } {
  const data = join(simHome(), "gateway");
  const pack = join(simHome(), "gateway-pack");
  const play = env("PLAY_HOME", "~/.local/share/sim-society/play").replace(/^~(?=\/|$)/, homedir());
  mkdirSync(data, { recursive: true });
  mkdirSync(play, { recursive: true });
  mkdirSync(pack, { recursive: true });
  return { data, play, xbox: join(play, XBOX), pack };
}

/**
 * Its files, written before each start from a container and handed to the server's user (Docker's
 * user remapping leaves its folders unwritable from this machine's user, as in play-cli): Velocity's
 * configuration, Geyser's (Floodgate checks the Xbox sign-in; Geyser writes the rest itself), the kit's
 * Bedrock pack (src/world/minecraft/bedrock-pack.ts) in Geyser's packs, and the broadcaster, fetched again
 * each start as Bedrock moves; a failed fetch keeps the old one.
 */
function prepare(data: string, play: string, pack: string, toml: string, advertise: string): void {
  const script = [
    "set -e",
    `mkdir -p /play/${XBOX} /server/plugins/Geyser-Velocity/extensions/mcxboxbroadcast`,
    'printf %s "$1" > /server/velocity.toml',
    "cd /server/plugins/Geyser-Velocity",
    "[ -f config.yml ] || printf 'java:\\n  auth-type: floodgate\\n' > config.yml",
    // Geyser writes the key on its first start; from then on each start sets it.
    'sed -i "s|^    advertise-addresses:.*|$2|" config.yml',
    "mkdir -p packs && cp /pack/sim-society-kit.mcpack packs/",
    `if wget -q -O extensions/broadcaster.tmp ${BROADCASTER}; then mv extensions/broadcaster.tmp extensions/MCXboxBroadcastExtension.jar;`,
    "elif [ -f extensions/MCXboxBroadcastExtension.jar ]; then echo 'MCXboxBroadcast not updated: keeping the one there.' >&2;",
    "else echo 'could not fetch MCXboxBroadcast' >&2; exit 1; fi",
    "rm -f extensions/broadcaster.tmp",
    `chown -R 1000:1000 /server /play/${XBOX}`,
  ].join("\n");
  const r = spawnSync("docker", ["run", "--rm", "-v", `${data}:/server`, "-v", `${play}:/play`, "-v", `${pack}:/pack:ro`, "alpine:3", "sh", "-c", script, "sh", toml, advertise], { stdio: ["ignore", "ignore", "inherit"] });
  if (r.status !== 0) throw new Error(`preparing the gateway failed (${BROADCASTER})`);
}

/**
 * Whether the gateway brings its playit.gg tunnel: only for a Switch away from home (an advertised address),
 * with a playit.gg key, and when the play world's tunnel on the same account is not already up.
 */
export function wantsTunnel(o: { advertise: string; key: string; playTunnel: string }): boolean {
  return o.advertise.trim() !== "" && o.key !== "" && o.playTunnel !== "running";
}

function compose(profiles: string[], ...args: string[]): void {
  const { data, xbox } = dirs();
  const r = spawnSync("docker", ["compose", "--progress", "quiet", "-f", COMPOSE, ...profiles.flatMap((p) => ["--profile", p]), ...args], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, SIM_GATEWAY_DATA: data, SIM_GATEWAY_XBOX: xbox, SIM_SERVER: String(here().slot) },
  });
  if (r.status !== 0) throw new Error(`docker compose -f gateway.compose.yml ${args.join(" ")} failed`);
}

const logs = (since = "10m") => {
  const r = spawnSync("docker", ["logs", "--since", since, GATEWAY], { encoding: "utf8" });
  return `${r.stdout ?? ""}${r.stderr ?? ""}`;
};

/** The broadcaster's sign-in request, if it is waiting for one: the world's Xbox account signs in once. */
export function xboxSignIn(): string | undefined {
  const lines = logs().split("\n");
  const ask = lines.findLastIndex((l) => l.includes("microsoft.com/link"));
  const done = lines.findLastIndex((l) => /mcxboxbroadcast.*(Creation of Xbox LIVE session was successful|Successfully)/i.test(l));
  return ask > done ? lines[ask].replace(/^.*?To sign in/, "To sign in") : undefined;
}

/** Starts the gateway and waits until Geyser listens. The play world holds the same Bedrock port and Xbox account. */
export async function gatewayUp(timeoutMs = 180_000): Promise<void> {
  if (container(PLAY) === "running") throw new Error("the play world is up and holds the Switch's port and Xbox account: pnpm play:down first");
  const other = gatewayOf();
  if (other !== undefined && other !== here().slot) throw new Error(`the gateway is open for a run on research server ${other}: one run at a time can have Switch players`);
  const { data, play, pack } = dirs();
  writeFileSync(join(pack, "sim-society-kit.mcpack"), zip(packFiles(chatLines(env("SIM_BEDROCK_CHAT_LINES", "")))));
  prepare(data, play, pack, velocityToml({ port: Number(env("SIM_GATEWAY_PORT", "25567")), backend: here().port }), advertiseLine(env("SIM_GATEWAY_ADVERTISE", ""), await homeAddress()));
  const t0 = Date.now(), since = new Date(t0 - 2000).toISOString();
  const tunnel = wantsTunnel({ advertise: env("SIM_GATEWAY_ADVERTISE", ""), key: env("PLAYIT_SECRET_KEY", ""), playTunnel: container(PLAY_TUNNEL) });
  compose(tunnel ? ["tunnel"] : [], "up", "-d");
  while (!/\[geyser\]: Done/.test(logs(since))) {
    if (container(GATEWAY) !== "running") throw new Error(`the gateway stopped while starting (docker logs ${GATEWAY})`);
    if (Date.now() - t0 > timeoutMs) throw new Error(`the gateway did not start within ${timeoutMs / 1000} s (docker logs ${GATEWAY})`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** Closes this server's gateway, and leaves one that leads to another server. */
export function gatewayDown(): void {
  const of = gatewayOf();
  if (of !== undefined && of !== here().slot) return;
  if (container(GATEWAY) !== "" || container(TUNNEL) !== "") compose(["tunnel"], "down");
}

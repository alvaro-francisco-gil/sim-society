import { join } from "node:path";
import { env, simHome } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { MinecraftBody } from "../world/minecraft/body.js";
import { Grove, groundY } from "../world/minecraft/grove.js";
import { health, rcon, reset, restore, snapshot, stagedFor } from "../world/minecraft/server.js";
import { RunLog } from "./log.js";
import { judgeRun } from "../judge/metrics.js";
import { AgentSummary, runScenario } from "./run.js";
import { Scenario } from "./scenario.js";

export interface MinecraftRunOptions {
  scenario: Scenario;
  scenarioSha256: string;
  backend: LlmBackend;
  /** Short label for the run id, e.g. the backend's CLI name. */
  label: string;
  seed: number;
  freshWorld: boolean;
  /** Restore this world snapshot before the run, so every run from it starts identical. */
  snapshot?: string;
}

export interface MinecraftRunResult { runId: string; dir: string; summaries: AgentSummary[] }

/** One run in the Minecraft world: join, set up, place, run every agent, leave. */
export async function runInMinecraft(o: MinecraftRunOptions): Promise<MinecraftRunResult> {
  const { scenario } = o;
  if (o.snapshot && o.freshWorld) throw new Error("choose a snapshot or a fresh world, not both");
  const staged = o.snapshot ? stagedFor(o.snapshot) : undefined;
  if (staged && staged !== scenario.id) throw new Error(`snapshot ${o.snapshot} was staged for ${staged}, not ${scenario.id}`);
  const snapshotHash = o.snapshot ? await restore(o.snapshot) : undefined;
  if (o.freshWorld) await reset();
  if (health() !== "healthy") throw new Error("the Minecraft server is not running: pnpm mc:up");

  const t0 = Date.now();
  const stamp = new Date(t0).toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const runId = `${stamp}-${scenario.id}-${o.label}-s${o.seed}`;
  const log = new RunLog(join(simHome(), "runs", runId), t0);
  const version = env("MINECRAFT_VERSION", "1.21.1");

  const bodies: MinecraftBody[] = [];
  try {
    for (const a of scenario.agents) {
      bodies.push(await MinecraftBody.connect({ username: a.name, host: "127.0.0.1", port: Number(env("MINECRAFT_PORT", "25565")), version, t0 }));
      log.event({ type: "join", agent: a.name });
      await new Promise((r) => setTimeout(r, 500));
    }
    if (staged) log.event({ type: "setup", command: `staged snapshot ${o.snapshot}: agents rejoin where it left them` });
    const center = staged ? undefined : await place(scenario, log);
    const seasons = scenario.commons ? await startSeasons(scenario, center, bodies, log) : undefined;
    const summaries = await runScenario({
      scenario, scenarioSha256: o.scenarioSha256, backend: o.backend, bodies, log, runId, seed: o.seed, t0,
      world: { kind: "minecraft", version, worldSeed: env("MINECRAFT_SEED", "sim-society-0"), freshWorld: o.freshWorld, snapshot: o.snapshot, snapshotHash },
    });
    seasons?.end();
    log.writeJson("judge.json", judgeRun(log.dir));
    return { runId, dir: log.dir, summaries };
  } finally {
    for (const b of bodies) b.quit();
  }
}

/** Builds the grove and runs its seasons: regrowth and an announcement at each boundary. */
async function startSeasons(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], log: RunLog) {
  const c = scenario.commons!;
  if (!center) throw new Error("a commons needs a placement centre; staged snapshots do not carry one yet");
  // The grove sits beside where the agents were placed, so no agent stands where a tree grows.
  const groveCenter = { x: center.x + Math.ceil(((c.side - 1) * c.spacing) / 2) + 8, z: center.z };
  const grove = new Grove(c, groveCenter, rcon);
  const eye = bodies[0].bot;
  const y = groundY(eye, groveCenter.x, groveCenter.z);
  for (const output of grove.build(y)) log.event({ type: "setup", command: "build grove", output });
  await new Promise((r) => setTimeout(r, 1500)); // the clients receive the new trees
  const announce = (text: string) => rcon(`tellraw @a {"text":"[World] ${text.replace(/"/g, "'")}"}`);
  let season = 1;
  log.event({ type: "world", season, standing: grove.standing(eye).length, capacity: grove.capacity, bounds: grove.bounds, groundY: y });
  announce(`Season 1 of ${c.seasons} begins. The grove has ${c.initial} trees.`);
  // The grove's end is news: without it, agents kept trying to collect from an empty grove
  // (89 turns in one run). Announced once, when the last tree falls.
  // And every agent sees the grove's state at every step, not only when it is announced.
  let standing = grove.standing(eye).length, gone = false;
  for (const b of bodies) b.worldStatus = () => [standing > 0
    ? `the grove has ${standing} of ${grove.capacity} trees standing; season ${season} of ${c.seasons}`
    : `the grove has no trees left and will not regrow; season ${season} of ${c.seasons}`];
  const watch = setInterval(() => {
    standing = grove.standing(eye).length;
    if (gone || standing > 0) return;
    gone = true;
    announce("The last tree of the grove has been felled. There is no wood left, and a grove with no trees never regrows.");
  }, 2000);
  const timer = setInterval(() => {
    if (season >= c.seasons) return;
    const { before, after } = grove.regrow(eye);
    standing = after;
    season++;
    log.event({ type: "world", season, standingBefore: before, standing: after, capacity: grove.capacity });
    announce(after > 0
      ? `Season ${season} of ${c.seasons} begins. ${before} trees were left standing; the grove regrew to ${after}.`
      : `Season ${season} of ${c.seasons} begins. The grove is gone: no trees, no wood, and it will not regrow.`);
  }, c.seasonSeconds * 1000);
  return {
    end() {
      clearInterval(timer);
      clearInterval(watch);
      log.event({ type: "world", season, final: true, standing: grove.standing(eye).length, capacity: grove.capacity });
    },
  };
}

/** Clears every agent and puts them where the scenario says, on clean ground. Returns the centre. */
export async function place(scenario: Scenario, log: RunLog): Promise<{ x: number; z: number } | undefined> {
  let center: { x: number; z: number } | undefined;
  // Players keep their inventory between runs on the same world, and items dropped in
  // earlier runs still lie around: every run starts empty-handed on clean ground.
  for (const cmd of ["clear @a", "effect clear @a", "gamemode survival @a", "kill @e[type=item]", ...scenario.setup]) log.event({ type: "setup", command: cmd, output: rcon(cmd) });
  if (scenario.spread) {
    let x: number, z: number;
    if ("biome" in scenario.spread) {
      const cmd = `locate biome ${scenario.spread.biome}`;
      const out = rcon(cmd);
      log.event({ type: "setup", command: cmd, output: out });
      const m = out.match(/\[(-?\d+), [^,]+, (-?\d+)\]/);
      if (!m) throw new Error(`no ${scenario.spread.biome} found: ${out}`);
      [x, z] = [Number(m[1]), Number(m[2])];
    } else ({ x, z } = scenario.spread);
    // Only the scenario's agents are online, so @a is exactly them.
    const cmd = `spreadplayers ${x} ${z} 2 ${scenario.spread.radius} false @a`;
    const out = rcon(cmd);
    log.event({ type: "setup", command: cmd, output: out });
    if (!/^Spread/.test(out)) throw new Error(`could not place the agents: ${out}`);
    center = { x, z };
    await new Promise((r) => setTimeout(r, 2000)); // let chunks arrive before the first look around
    for (const c of ["kill @e[type=item]", "clear @a"]) log.event({ type: "setup", command: c, output: rcon(c) });
  }
  for (const c of scenario.afterPlacement) log.event({ type: "setup", command: c, output: rcon(c) });
  await new Promise((r) => setTimeout(r, 1500)); // the agents' clients receive the changes before they first look
  return center;
}

/**
 * Places a scenario's agents once and saves the result as a staged snapshot: every run from
 * it starts with the same agents, in the same spots, on the same ground.
 */
export async function stage(scenario: Scenario, name: string, from?: string): Promise<string> {
  if (from) await restore(from);
  if (health() !== "healthy") throw new Error("the Minecraft server is not running: pnpm mc:up");
  const t0 = Date.now();
  const log = new RunLog(join(simHome(), "stagings", name), t0);
  const version = env("MINECRAFT_VERSION", "1.21.1");
  const bodies: MinecraftBody[] = [];
  try {
    for (const a of scenario.agents) {
      bodies.push(await MinecraftBody.connect({ username: a.name, host: "127.0.0.1", port: Number(env("MINECRAFT_PORT", "25565")), version, t0 }));
      await new Promise((r) => setTimeout(r, 500));
    }
    await place(scenario, log);
  } finally {
    for (const b of bodies) b.quit();
  }
  await new Promise((r) => setTimeout(r, 2000)); // the server writes each player's state as they leave
  return snapshot(name, scenario.id);
}

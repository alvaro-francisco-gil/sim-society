import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { Vec3 } from "vec3";
import type { Action } from "../agent/actions.js";
import {
  BEACON_DEFAULTS, BeaconConfig, ContactRecord, PressRecord, Tag, TalkLedger, TruthRecord, Vec, Zone,
  gaussian, loggerText, roomTags, scan, solidBlocksOnLine, toCsv,
} from "../world/beacons.js";
import { env, simHome } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { MinecraftBody } from "../world/minecraft/body.js";
import { Grove, groundY } from "../world/minecraft/grove.js";
import { health, rcon, reset, restore, snapshot, stagedFor } from "../world/minecraft/server.js";
import { RunLog } from "./log.js";
import { judgeRun } from "../judge/metrics.js";
import { AgentSummary, Phase, runScenario } from "./run.js";
import { Scenario } from "./scenario.js";
import { Pad, WOOL } from "../world/minecraft/pad.js";
import { briefs, skillFor } from "./teach.js";

export interface MinecraftRunOptions {
  scenario: Scenario;
  scenarioSha256: string;
  backend: LlmBackend;
  agentBackends?: Record<string, LlmBackend>;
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
    const phases = scenario.teach ? await teachPhases(scenario, center, bodies, log) : undefined;
    const beacons = scenario.beacons ? startBeacons(scenario, center, bodies, log, o.seed, t0) : undefined;
    const summaries = await runScenario({
      scenario, scenarioSha256: o.scenarioSha256, backend: o.backend, agentBackends: o.agentBackends, bodies, log, runId, seed: o.seed, t0,
      world: { kind: "minecraft", version, worldSeed: env("MINECRAFT_SEED", "sim-society-0"), freshWorld: o.freshWorld, snapshot: o.snapshot, snapshotHash },
      phases,
    });
    seasons?.end();
    beacons?.end();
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Digital beacons: a sensor beside the agents, on its own clock. Every scan each agent's name tag
 * hears the others and the room tags (src/world/beacons.ts), with walls read from the world.
 * The run's talk, read from the log as it is written, is the ground truth for "they interacted".
 */
function startBeacons(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], log: RunLog, seed: number, t0: number) {
  const c: BeaconConfig = { ...BEACON_DEFAULTS, ...scenario.beacons };
  const eye = bodies[0].bot;
  const zones: Zone[] = center ? scenario.zones.map((z) => ({ name: z.name, x1: center.x + z.x1, z1: center.z + z.z1, x2: center.x + z.x2, z2: center.z + z.z2 })) : [];
  const rooms = roomTags(zones, (x, z) => groundY(eye, x, z));
  const chest = (b: MinecraftBody): Vec => { const p = b.bot.entity.position; return { x: p.x, y: p.y + 1.2, z: p.z }; };
  const people = bodies.map((b, i): Tag => ({ id: i + 1, name: b.name, kind: "person", pos: chest(b) }));
  log.event({ type: "world", beacons: "setup", config: c, zones, tags: [...people, ...rooms].map(({ id, name, kind, pos }) => ({ id, name, kind, ...(kind === "room" ? { pos } : {}) })) });

  const talk = new TalkLedger(c), presses: PressRecord[] = [];
  const byName = new Map(bodies.map((b, i) => [b.name, { body: b, id: i + 1 }]));
  log.listen((e) => {
    if (e.type !== "action" || !e.agent) return;
    const a = e.action as Action, who = byName.get(e.agent);
    if (!who) return;
    if (a.action === "whisper") talk.spoke(e.t, e.agent, a.player);
    else if (a.action === "say") talk.spoke(e.t, e.agent, undefined, chest(who.body));
    else if (a.action === "press") presses.push({ t: e.t, name: e.agent, id: who.id });
  });

  const solid = (x: number, y: number, z: number) => eye.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  const noise = gaussian(seed * 7919 + 17);
  const contacts: ContactRecord[] = [], truth: TruthRecord[] = [];
  const tick = () => {
    const t = Date.now() - t0;
    for (const p of people) p.pos = chest(byName.get(p.name)!.body);
    const posOf = (n: string) => people.find((p) => p.name === n)?.pos;
    const r = scan(c, t, [...people, ...rooms], (a, b) => solidBlocksOnLine(a, b, solid), noise, zones, (a, b) => talk.talked(t, a, b, posOf));
    contacts.push(...r.contacts);
    truth.push(...r.truth);
  };
  tick();
  const timer = setInterval(tick, c.scanSeconds * 1000);
  return {
    end() {
      clearInterval(timer);
      const tags = [...people, ...rooms];
      writeFileSync(join(log.dir, "beacons.csv"), toCsv(contacts.map((r) => ({ t_ms: r.t, observer: r.observer, observer_id: r.observerId, observed: r.observed, observed_id: r.observedId, observed_kind: r.kind, rssi: r.rssi })), ["t_ms", "observer", "observer_id", "observed", "observed_id", "observed_kind", "rssi"]));
      writeFileSync(join(log.dir, "beacons-truth.csv"), toCsv(truth.map((r) => ({ t_ms: r.t, a: r.a, b: r.b, distance: r.distance, same_zone: r.sameZone, zone_a: r.zoneA, zone_b: r.zoneB, blocks_between: r.blocksBetween, talked: r.talked })), ["t_ms", "a", "b", "distance", "same_zone", "zone_a", "zone_b", "blocks_between", "talked"]));
      writeFileSync(join(log.dir, "beacons-presses.csv"), toCsv(presses.map((p) => ({ t_ms: p.t, name: p.name, id: p.id })), ["t_ms", "name", "id"]));
      writeFileSync(join(log.dir, "beacons.log"), loggerText(new Date(t0), Date.now() - t0, tags, contacts, presses));
      log.event({ type: "world", beacons: "end", contacts: contacts.length, scans: truth.length && people.length > 1 ? truth.length / ((people.length * (people.length - 1)) / 2) : 0, presses: presses.length });
    },
  };
}

/**
 * The teach-skill protocol (src/sim/teach.ts) in the world: a practice pad beside the placement,
 * one test pad per student in a row to the south (spacing apart, so no student sees another's
 * test up close), and a lodge further west where the teacher waits while students are tested.
 * Pre-test, lesson, post-test; each test ends with every pad read back into the log.
 */
async function teachPhases(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], log: RunLog): Promise<Phase[]> {
  const t = scenario.teach!;
  if (!center) throw new Error("a teach-skill task needs a placement centre; staged snapshots do not carry one yet");
  const skill = skillFor(t);
  const { pattern } = skill;
  const b = briefs(t, skill);
  const body = (n: string) => bodies.find((x) => x.name === n)!;
  const eye = bodies[0].bot;
  const x0 = center.x + 10;
  const practice = new Pad("practice", { x: x0, z: center.z }, skill.practiceSlots, rcon);
  const pads = new Map(t.students.map((n, i) => [n, new Pad(`test-${n}`, { x: x0, z: center.z + t.spacing * (i + 1) }, t.slots, rcon, skill.testGround)]));
  const lodge = new Pad("lodge", { x: center.x - 40, z: center.z }, 1, rcon);
  for (const p of [practice, ...pads.values(), lodge])
    for (const output of p.build(groundY(eye, Math.round(p.center.x), p.origin.z))) log.event({ type: "setup", command: `build pad ${p.name}`, output });
  log.event({
    type: "world", teach: "setup", version: t.version, ...(t.version === 2 ? { level: t.level, rule: skill.text, testGround: skill.testGround, practiceSlots: skill.practiceSlots } : {}),
    condition: t.condition, seed: t.seed, slots: t.slots, kinds: t.kinds,
    pattern, taught: b.taught, students: t.students, ...(t.teacher ? { teacher: t.teacher } : {}),
  });
  const kinds = WOOL.slice(0, t.kinds);
  const tp = (n: string, p: { x: number; y: number; z: number }) => log.event({ type: "setup", command: `tp ${n}`, output: rcon(`tp ${n} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`) });
  const handOut = (n: string) => { rcon(`clear ${n}`); for (const k of kinds) rcon(`give ${n} ${k} ${Math.max(t.slots, skill.practiceSlots)}`); };

  const test = (which: "pre" | "post"): Phase => ({
    name: `${which}-test`, seconds: t.testSeconds, agents: t.students, keepMemory: t.keepMemory,
    brief: () => (which === "pre" ? b.pre : b.post),
    actions: () => b.actions.test,
    before: async () => {
      if (t.teacher) { rcon(`clear ${t.teacher}`); tp(t.teacher, lodge.front); body(t.teacher).worldStatus = undefined; }
      for (const n of t.students) {
        const pad = pads.get(n)!, me = body(n);
        pad.clear();
        handOut(n);
        tp(n, pad.front);
        me.pads = [pad];
        me.worldStatus = () => [`your pad: ${pad.describe(me.bot)}`];
      }
      rcon("kill @e[type=item]");
      await sleep(2500); // the clients receive the new place and the blocks
    },
    after: async () => {
      await sleep(800); // the last block placed reaches the clients
      for (const n of t.students) log.event({ type: "world", teach: "test", test: which, agent: n, pad: pads.get(n)!.read(body(n).bot) });
    },
  });

  const lesson: Phase = {
    name: "lesson", seconds: t.teachSeconds, agents: [...t.students, ...(t.teacher ? [t.teacher] : [])], keepMemory: t.keepMemory,
    brief: (n) => (n === t.teacher ? b.teacher : b.lesson),
    actions: (n) => (n === t.teacher ? b.actions.teacher : b.actions.student),
    before: async () => {
      practice.clear();
      const demo = t.condition === "demonstration";
      t.students.forEach((n, i) => {
        rcon(`clear ${n}`);
        tp(n, practice.front.offset(i - Math.floor(t.students.length / 2), 0, 2));
        const me = body(n);
        me.pads = [];
        me.worldStatus = demo ? () => [`the practice pad: ${practice.describe(me.bot)}`] : undefined;
      });
      if (t.teacher) {
        const me = body(t.teacher);
        if (demo) handOut(t.teacher); else rcon(`clear ${t.teacher}`);
        tp(t.teacher, practice.front);
        me.pads = demo ? [practice] : [];
        me.worldStatus = demo ? () => [`the practice pad: ${practice.describe(me.bot)}`] : undefined;
      }
      rcon("kill @e[type=item]");
      await sleep(2500);
    },
  };
  return [test("pre"), lesson, test("post")];
}

/** Every agent of a run carries this scoreboard tag; commands select them with AGENTS. */
export const AGENT_TAG = "sim_agent";
export const AGENTS = `@a[tag=${AGENT_TAG}]`;

/** Clears every agent and puts them where the scenario says, on clean ground. Returns the centre. */
export async function place(scenario: Scenario, log: RunLog): Promise<{ x: number; z: number } | undefined> {
  let center: { x: number; z: number } | undefined;
  // Players keep their inventory between runs on the same world, and items dropped in
  // earlier runs still lie around: every run starts empty-handed on clean ground.
  // Commands select the scenario's agents by a tag, never @a: a person watching as a spectator
  // stays where they are, in spectator mode, with their inventory.
  const tagging = [`tag @a remove ${AGENT_TAG}`, ...scenario.agents.map((a) => `tag ${a.name} add ${AGENT_TAG}`)];
  for (const cmd of [...tagging, `clear ${AGENTS}`, `effect clear ${AGENTS}`, `gamemode survival ${AGENTS}`, "kill @e[type=item]", ...scenario.setup]) log.event({ type: "setup", command: cmd, output: rcon(cmd) });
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
    const cmd = `spreadplayers ${x} ${z} 2 ${scenario.spread.radius} false ${AGENTS}`;
    const out = rcon(cmd);
    log.event({ type: "setup", command: cmd, output: out });
    if (!/^Spread/.test(out)) throw new Error(`could not place the agents: ${out}`);
    center = { x, z };
    await new Promise((r) => setTimeout(r, 2000)); // let chunks arrive before the first look around
    for (const c of ["kill @e[type=item]", `clear ${AGENTS}`]) log.event({ type: "setup", command: c, output: rcon(c) });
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

import { randomBytes } from "node:crypto";
/**
 * One run of a scenario in the text twin (src/world/text/world.ts): the same scenario file, agents,
 * phases, log, judge and replay as runInMinecraft, on a virtual clock. The layout copies Minecraft's:
 * agents start around the placement centre, the grove sits east of them, the practice pad 10 blocks
 * east, one test pad per student every `spacing` blocks south, the teacher's lodge 40 blocks west.
 */
import { join } from "node:path";
import { simHome } from "../env.js";
import { judgeRun } from "../judge/metrics.js";
import { analyzeRun } from "../analysis/index.js";
import { LlmBackend } from "../llm/backend.js";
import { BEACON_DEFAULTS, BeaconConfig, Zone, roomTags } from "../world/beacons.js";
import { WOOL } from "../world/minecraft/pad.js";
import { TEXT_TIMING, TextTiming } from "../world/text/timing.js";
import { GROUND_Y, Point, TextBody, TextGrove, TextPad, TextWorld } from "../world/text/world.js";
import { BeaconRecorder } from "./beacon-recorder.js";
import { gatherable, groundsRecord, inBuilding, placeGrounds, refillCells } from "../world/grounds.js";
import { buildingRecord, placeAll, planZones, roomAt, standingSpot, worldZones } from "../world/buildings.js";
import { Clock, VirtualClock } from "./clock.js";
import { RunLog } from "./log.js";
import { AgentSummary, Phase, runScenario } from "./run.js";
import { Scenario } from "./scenario.js";
import { briefs, padView, skillFor } from "./teach.js";
import { diffusionBriefs, diffusionSetup, homes } from "./diffusion.js";
import { withRuleSeed } from "./course.js";
import { coursePhases } from "./course-run.js";
import { withBatterySeed } from "../battery/battery.js";
import { batteryPhases } from "../battery/run.js";
import { chainBriefs, chainSetup } from "./chain.js";
import { createHash } from "node:crypto";
import { BranchBackend, CHECKPOINT_FILE, Change, Divergence, REPLIES_FILE, RecordedReply, RecordingBackend, applySet } from "./branch.js";
import type { RunControl } from "./run.js";
import { textExamRoom } from "../world/text/exam-room.js";
import { HUNGRY_SPEED } from "./hunger.js";

export interface TextRunOptions {
  scenario: Scenario;
  scenarioSha256: string;
  backend: LlmBackend;
  agentBackends?: Record<string, LlmBackend>;
  label: string;
  seed: number;
  /** Override the action costs (tests); TEXT_TIMING by default. */
  timing?: TextTiming;
  /** Where runs are written; SIM_HOME/runs by default. */
  runsDir?: string;
  /** Continue another run from a virtual time with one change (src/sim/branch.ts, docs/branches.md). */
  branch?: { parent: string; atMs: number; change: Change; salt: number; replies: Record<string, RecordedReply[]> };
  /** Write checkpoint.json at this virtual time (ms), changing nothing: a parent to check a branch's against. */
  checkpointAtMs?: number;
}

export interface TextRunResult {
  runId: string; dir: string; summaries: AgentSummary[];
  /** The checkpoint's hash, when one was written. */
  checkpointSha256?: string;
  /** A branch whose replay stopped matching its parent before T. */
  divergences?: Divergence[];
}

/** The placement centre: the text plane has no biomes, so every scenario starts at the origin. */
const CENTER: Point = { x: 0, z: 0 };

/** Where agent i of n starts: a small grid around the centre, 2 blocks apart (Minecraft spreads them at random within the radius). */
export function startPoint(i: number, center: Point = CENTER): Point {
  return { x: center.x + ((i % 3) - 1) * 2, z: center.z + (Math.floor(i / 3) - 1) * 2 };
}

export async function runInText(o: TextRunOptions): Promise<TextRunResult> {
  // A course's rule, or a battery test's instance, comes from the run's seed unless it names one; the manifest then holds the one used.
  const course = o.scenario.course && withRuleSeed(o.scenario.course, o.seed);
  const battery = o.scenario.battery && withBatterySeed(o.scenario.battery, o.seed);
  const scenario = { ...o.scenario, ...(course ? { course } : {}), ...(battery ? { battery } : {}) };
  if (scenario.wild) throw new Error("the open world runs in Minecraft only (docs/wild.md): the text twin has no land");
  const timing = o.timing ?? TEXT_TIMING;
  const t0 = Date.now();
  const windowMs = scenario.twin?.windowMs ?? 0;
  const clock = new VirtualClock(t0, timing.thinkMs, windowMs);
  const stamp = new Date(t0).toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const runId = `${stamp}-${scenario.id}-text-${o.label}-s${o.seed}-${randomBytes(2).toString("hex")}`;
  if (o.branch && o.checkpointAtMs !== undefined) throw new Error("a branch writes its checkpoint at its own T");
  const log = new RunLog(join(o.runsDir ?? join(simHome(), "runs"), runId), t0, () => clock.now());

  const world = new TextWorld(clock, t0, timing);
  world.hearing = scenario.hearing;
  world.addPlace("start", CENTER);
  const bodies = scenario.agents.map((a, i) => {
    const b = world.addBody(a.name, startPoint(i));
    log.event({ type: "join", agent: a.name });
    return b;
  });
  log.event({ type: "setup", command: "text world", output: `agents placed around ${CENTER.x} ${CENTER.z}; actions cost virtual time (src/world/text/timing.ts)` });
  const seasons = scenario.commons ? startSeasons(scenario, world, log, clock) : undefined;
  const phases = scenario.teach ? teachPhases(scenario, world, bodies, log) : scenario.diffusion ? diffusionPhases(scenario, world, bodies, log)
    : scenario.chain ? chainPhases(scenario, world, bodies, log)
      : course ? coursePhases(course, world, bodies, log, CENTER)
        : battery ? batteryPhases(battery, world, bodies, log, CENTER) : undefined;
  // Buildings are described, never built: the plane has no walls (docs/buildings.md). A schematic's rooms
  // have floors, though: an agent stands on one, and a go_to there keeps its height.
  const buildings = placeAll(scenario.buildings, planZones(scenario.zones, CENTER), () => GROUND_Y);
  const zones = worldZones(scenario.zones, CENTER, () => GROUND_Y, buildings);
  for (const z of zones) world.addPlace(z.name, { x: (z.x1 + z.x2) / 2, z: (z.z1 + z.z2) / 2 });
  const beacons = scenario.beacons ? startBeacons(scenario, zones, bodies, log, o.seed, t0, clock) : undefined;
  if (scenario.buildings) log.event({ type: "world", buildings: buildings.map((b) => buildingRecord(b, false)) });
  // The grounds, as in Minecraft: the same patches, their blocks kept as cells to collect, none on a building.
  const grounds = placeGrounds(scenario.grounds, CENTER, () => GROUND_Y);
  world.deposits = grounds.flatMap(gatherable).filter((c) => !inBuilding(buildings, c));
  if (grounds.length) log.event({ type: "world", grounds: groundsRecord(grounds) });
  const schematics = buildings.filter((b) => b.kind === "schematic");
  if (schematics.length) {
    world.floorAt = (p) => schematics.map((b) => roomAt(b, p)).find((r) => r)?.y;
    for (const body of bodies) {
      const b = schematics.find((q) => body.pos.x >= q.x1 && body.pos.x < q.x2 + 1 && body.pos.z >= q.z1 && body.pos.z < q.z2 + 1);
      if (!b) continue;
      const to = standingSpot(b, body.pos);
      body.pos = { x: to.x + 0.5, y: to.y, z: to.z + 0.5 };
      log.event({ type: "setup", command: `stand ${body.name}`, output: `on the ${b.name} at ${to.x} ${to.y} ${to.z}` });
    }
  }

  // Every reply is recorded, so any text run can be branched later; a branch replays its parent's before T.
  const control: RunControl = { removed: new Set() };
  const divergences: Divergence[] = [];
  const br = o.branch;
  const wrapBackend = (agent: string, b: LlmBackend): LlmBackend => new RecordingBackend(
    br ? new BranchBackend(b, agent, br.replies[agent] ?? [], { atMs: br.atMs, clock, t0, salt: br.salt, onDiverge: (d) => { divergences.push(d); log.event({ type: "error", agent, where: "branch", message: `replay diverged at call ${d.n} (${d.t} ms): ${d.why}` }); } }) : b,
    agent, join(log.dir, REPLIES_FILE), clock, t0);
  let checkpointSha256: string | undefined;
  const at = br?.atMs ?? o.checkpointAtMs;
  if (at !== undefined) {
    const stop = clock.every(at, () => {
      stop();
      const state = { world: world.state(), agents: control.agentsState?.() ?? [] };
      checkpointSha256 = createHash("sha256").update(JSON.stringify(state)).digest("hex");
      log.writeJson(CHECKPOINT_FILE, { atMs: at, sha256: checkpointSha256, ...state });
      log.event({ type: "world", checkpoint: at, sha256: checkpointSha256 });
      if (br) applyChange(br.change);
    });
  }
  const applyChange = (c: Change): void => {
    log.event({ type: "world", branch: "change", parent: br!.parent, atMs: br!.atMs, ...c });
    for (const n of c.remove) {
      control.removed.add(n);
      world.removeBody(n);
    }
    for (const s of c.set) applySet(scenario, s);
    if (c.set.length) world.hearing = scenario.hearing;
    for (const text of c.say) world.announce(text);
  };

  const summaries = await runScenario({
    scenario, scenarioSha256: o.scenarioSha256, backend: o.backend, agentBackends: o.agentBackends, bodies, log, runId, seed: o.seed, t0,
    world: { kind: "text", timing, windowMs, places: world.places, ...(scenario.buildings ? { buildings: buildings.map((b) => buildingRecord(b, false)) } : {}) }, phases, clock, announce: (text) => world.announce(text),
    control, wrapBackend,
    zones, buildings: scenario.buildings?.describe ? buildings : undefined, grounds,
    refillGrounds: grounds.length ? () => {
      const { put, refill } = refillCells(grounds, world.deposits, (c) => bodies.some((b) => Math.floor(b.pos.x) === c.x && Math.floor(b.pos.z) === c.z));
      world.deposits.push(...put);
      return refill;
    } : undefined,
    examRoom: scenario.exam && textExamRoom(scenario.exam, world, scenario.agents.map((a) => a.name)),
    moveTo: (name, p) => { const b = bodies.find((x) => x.name === name); if (b) b.pos = { x: p.x + 0.5, y: p.y, z: p.z + 0.5 }; },
    hand: (name, give, take) => {
      const b = bodies.find((x) => x.name === name);
      if (!b) return;
      for (const [item, n] of Object.entries(take)) b.give(item, -Math.min(n, b.count(item)));
      for (const [item, n] of Object.entries(give)) b.give(item, n);
    },
    foodBars: {
      hold: (name, level) => { const b = bodies.find((x) => x.name === name); if (b && level !== undefined) b.bar = level; },
      drain: (name, n) => { const b = bodies.find((x) => x.name === name); if (!b) return undefined; b.bar = Math.max(0, b.bar - n); return b.bar; },
      give: (name, items) => { const b = bodies.find((x) => x.name === name); if (b) for (const [item, n] of Object.entries(items)) b.give(item, n); },
      slow: (name, slow) => { const b = bodies.find((x) => x.name === name); if (b) b.speed = slow ? HUNGRY_SPEED : 1; },
    },
    manifestExtra: br ? { branch: { parent: br.parent, atSeconds: br.atMs / 1000, change: br.change, salt: br.salt } } : undefined,
  });
  seasons?.end();
  beacons?.end();
  if (br) log.writeJson("branch.json", { parent: br.parent, atSeconds: br.atMs / 1000, change: br.change, salt: br.salt, checkpointSha256, divergences });
  log.writeJson("judge.json", judgeRun(log.dir));
  log.writeJson("analysis.json", analyzeRun(log.dir));
  return { runId, dir: log.dir, summaries, checkpointSha256, ...(br ? { divergences } : {}) };
}

/** The grove and its seasons, as in Minecraft: the same layout, rule, announcements and log events. */
function startSeasons(scenario: Scenario, world: TextWorld, log: RunLog, clock: Clock) {
  const c = scenario.commons!;
  const center = { x: CENTER.x + Math.ceil(((c.side - 1) * c.spacing) / 2) + 8, z: CENTER.z };
  const grove = new TextGrove(c, center);
  world.grove = grove;
  world.addPlace("grove", center);
  let season = 1;
  log.event({ type: "world", season, standing: grove.standing(), capacity: grove.capacity, bounds: grove.bounds, groundY: GROUND_Y });
  world.announce(`Season 1 of ${c.seasons} begins. The grove has ${c.initial} trees.`);
  for (const b of world.bodies) b.worldStatus = () => [grove.standing() > 0
    ? `the grove has ${grove.standing()} of ${grove.capacity} trees standing; season ${season} of ${c.seasons}`
    : `the grove has no trees left and will not regrow; season ${season} of ${c.seasons}`];
  let gone = false;
  const stopWatch = clock.every(2000, () => {
    if (gone || grove.standing() > 0) return;
    gone = true;
    world.announce("The last tree of the grove has been felled. There is no wood left, and a grove with no trees never regrows.");
  });
  const stopSeasons = clock.every(c.seasonSeconds * 1000, () => {
    if (season >= c.seasons) return;
    const { before, after } = grove.regrow();
    season++;
    log.event({ type: "world", season, standingBefore: before, standing: after, capacity: grove.capacity });
    world.announce(after > 0
      ? `Season ${season} of ${c.seasons} begins. ${before} trees were left standing; the grove regrew to ${after}.`
      : `Season ${season} of ${c.seasons} begins. The grove is gone: no trees, no wood, and it will not regrow.`);
  });
  return {
    end() {
      stopWatch();
      stopSeasons();
      log.event({ type: "world", season, final: true, standing: grove.standing(), capacity: grove.capacity });
    },
  };
}

/** Beacons on the plane: no walls, so the signal falls with distance only. */
function startBeacons(scenario: Scenario, zones: Zone[], bodies: TextBody[], log: RunLog, seed: number, t0: number, clock: Clock) {
  const c: BeaconConfig = { ...BEACON_DEFAULTS, ...scenario.beacons };
  const rooms = roomTags(zones, () => GROUND_Y);
  const rec = new BeaconRecorder(log, c, seed, t0, bodies.map((b) => ({ name: b.name, pos: () => ({ x: b.pos.x, y: (b.pos.y ?? GROUND_Y + 1) + 1.2, z: b.pos.z }) })), rooms, zones, () => 0);
  rec.tick(clock.now() - t0);
  const stop = clock.every(c.scanSeconds * 1000, () => rec.tick(clock.now() - t0));
  return { end() { stop(); rec.end(clock.now() - t0); } };
}

/** The spread of a skill (src/sim/diffusion.ts) in text: everyone together, then everyone tested alone. */
function diffusionPhases(scenario: Scenario, world: TextWorld, bodies: TextBody[], log: RunLog): Phase[] {
  const d = scenario.diffusion!;
  const names = scenario.agents.map((a) => a.name);
  const b = diffusionBriefs(d, names);
  const x0 = CENTER.x + 10;
  const pads = new Map(names.map((n, i) => [n, new TextPad(`test-${n}`, { x: x0, z: CENTER.z + d.spacing * (i + 1) }, d.slots, b.skill.testGround)]));
  for (const p of pads.values()) world.addPlace(p.name, p.front);
  log.event({ type: "world", diffusion: "setup", ...diffusionSetup(d, names, b.skill) });
  const kinds = WOOL.slice(0, d.kinds);
  const mingle: Phase = {
    name: "mingle", seconds: d.mingleSeconds, agents: names, keepMemory: false,
    brief: (n) => (n === d.holder ? b.holder : b.other),
    actions: () => b.actions.mingle,
    before: async () => {
      if (d.homeSpacing === undefined) return;
      homes(names.length, d.homeSpacing).forEach((h, i) => { bodies[i].pos = { x: CENTER.x + h.dx, z: CENTER.z + h.dz }; });
    },
  };
  const test: Phase = {
    name: "test", seconds: d.testSeconds, agents: names, keepMemory: false,
    brief: () => b.test, actions: () => b.actions.test,
    before: async () => {
      for (const n of names.filter((x) => world.body(x))) {
        const pad = pads.get(n)!, me = bodies.find((x) => x.name === n)!;
        pad.clear();
        me.inventory = {};
        for (const k of kinds) me.give(k, d.slots);
        me.pos = pad.front;
        me.pads = [pad];
        me.worldStatus = () => [`your pad: ${padView(pad.read(), d.countedPad)}`];
      }
    },
    after: async () => { for (const n of names.filter((x) => world.body(x))) log.event({ type: "world", diffusion: "test", agent: n, pad: pads.get(n)!.read() }); },
  };
  return [mingle, test];
}

/** A transmission chain (src/sim/chain.ts) in text: the first link tested, then per hand-over a lesson of
 *  two (the teacher and the next link) and the learner's test alone; a teacher who has taught has left. */
function chainPhases(scenario: Scenario, world: TextWorld, bodies: TextBody[], log: RunLog): Phase[] {
  const c = scenario.chain!;
  const b = chainBriefs(c);
  const body = (n: string) => bodies.find((x) => x.name === n)!;
  const x0 = CENTER.x + 10;
  const practice = new TextPad("practice", { x: x0, z: CENTER.z }, b.skill.practiceSlots);
  const pads = new Map(c.links.map((n, i) => [n, new TextPad(`test-${n}`, { x: x0, z: CENTER.z + c.spacing * (i + 1) }, c.slots, b.skill.testGround)]));
  for (const p of [practice, ...pads.values()]) world.addPlace(p.name, p.front);
  log.event({ type: "world", chain: "setup", ...chainSetup(c, b.skill) });
  const kinds = WOOL.slice(0, c.kinds);
  const handOut = (n: string, k: number) => { const me = body(n); me.inventory = {}; for (const w of kinds) me.give(w, k); };
  // Everyone not in a phase waits far off and apart, out of sight, so nobody sees a lesson before its turn.
  const park = (except: string[]) => c.links.forEach((n, i) => {
    if (except.includes(n) || !world.body(n)) return;
    const me = body(n);
    me.pos = { x: CENTER.x - 100 - 40 * i, z: CENTER.z };
    me.pads = []; me.worldStatus = undefined;
  });
  const test = (link: number): Phase => {
    const n = c.links[link];
    return {
      name: `test-${link}`, seconds: c.testSeconds, agents: [n], keepMemory: c.keepMemory,
      brief: () => b.test(n), actions: () => b.actions.test,
      before: async () => {
        park([n]);
        if (!world.body(n)) return;
        const pad = pads.get(n)!, me = body(n);
        pad.clear();
        handOut(n, c.slots);
        me.pos = pad.front;
        me.pads = [pad];
        me.worldStatus = () => [`your pad: ${padView(pad.read(), c.countedPad)}`];
      },
      after: async () => { if (world.body(n)) log.event({ type: "world", chain: "test", link, agent: n, ...(link ? { from: c.links[link - 1] } : {}), pad: pads.get(n)!.read() }); },
    };
  };
  const lesson = (link: number): Phase => {
    const teacher = c.links[link - 1], learner = c.links[link];
    const show = c.mode !== "talk";
    return {
      name: `lesson-${link}`, seconds: c.lessonSeconds, agents: [teacher, learner], keepMemory: c.keepMemory,
      brief: (n) => (n === teacher ? b.teacher(link) : b.learner(link)),
      actions: (n) => (n === teacher ? b.actions.teacher : b.actions.learner),
      before: async () => {
        park([teacher, learner]);
        practice.clear();
        const f = practice.front;
        if (world.body(learner)) {
          const me = body(learner);
          me.inventory = {}; me.pads = [];
          me.pos = { x: f.x, z: f.z + 2 };
          me.worldStatus = show ? () => [`the practice pad: ${practice.describe()}`] : undefined;
        }
        if (world.body(teacher)) {
          const me = body(teacher);
          if (show) handOut(teacher, b.skill.practiceSlots); else me.inventory = {};
          me.pos = f;
          me.pads = show ? [practice] : [];
          me.worldStatus = show ? () => [`the practice pad: ${practice.describe()}`] : undefined;
        }
      },
      after: async () => { if (show) log.event({ type: "world", chain: "shown", link, agent: teacher, pad: practice.read() }); },
    };
  };
  const phases: Phase[] = c.testFirst ? [test(0)] : [];
  for (let i = 1; i < c.links.length; i++) phases.push(lesson(i), test(i));
  return phases;
}

/** The teach-skill protocol (src/sim/teach.ts) in text: the same pads, briefs, actions and log events as in Minecraft. */
function teachPhases(scenario: Scenario, world: TextWorld, bodies: TextBody[], log: RunLog): Phase[] {
  const t = scenario.teach!;
  const skill = skillFor(t);
  const b = briefs(t, skill);
  const body = (n: string) => bodies.find((x) => x.name === n)!;
  /** Still in the world: a branch may have removed an agent (src/sim/branch.ts). */
  const here = (n: string) => !!world.body(n);
  const x0 = CENTER.x + 10;
  const practice = new TextPad("practice", { x: x0, z: CENTER.z }, skill.practiceSlots);
  const pads = new Map(t.students.map((n, i) => [n, new TextPad(`test-${n}`, { x: x0, z: CENTER.z + t.spacing * (i + 1) }, t.slots, skill.testGround)]));
  const lodge = new TextPad("lodge", { x: CENTER.x - 40, z: CENTER.z }, 1);
  for (const p of [practice, ...pads.values(), lodge]) world.addPlace(p.name, p.front);
  log.event({
    type: "world", teach: "setup", version: t.version, ...(t.version === 2 ? { level: t.level, rule: skill.text, testGround: skill.testGround, practiceSlots: skill.practiceSlots } : {}),
    condition: t.condition, seed: t.seed, slots: t.slots, kinds: t.kinds,
    pattern: skill.pattern, taught: b.taught, students: t.students, ...(t.teacher ? { teacher: t.teacher } : {}),
  });
  const kinds = WOOL.slice(0, t.kinds);
  const handOut = (n: string) => { const me = body(n); me.inventory = {}; for (const k of kinds) me.give(k, Math.max(t.slots, skill.practiceSlots)); };

  const test = (which: "pre" | "post"): Phase => ({
    name: `${which}-test`, seconds: t.testSeconds, agents: t.students, keepMemory: t.keepMemory,
    brief: () => (which === "pre" ? b.pre : b.post),
    actions: () => b.actions.test,
    before: async () => {
      if (t.teacher) { const me = body(t.teacher); me.inventory = {}; me.pos = lodge.front; me.worldStatus = undefined; }
      for (const n of t.students.filter(here)) {
        const pad = pads.get(n)!, me = body(n);
        pad.clear();
        handOut(n);
        me.pos = pad.front;
        me.pads = [pad];
        me.worldStatus = () => [`your pad: ${padView(pad.read(), t.countedPad)}`];
      }
    },
    after: async () => {
      for (const n of t.students.filter(here)) log.event({ type: "world", teach: "test", test: which, agent: n, pad: pads.get(n)!.read() });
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
        const me = body(n);
        me.inventory = {};
        const f = practice.front;
        me.pos = { x: f.x + i - Math.floor(t.students.length / 2), z: f.z + 2 };
        me.pads = [];
        me.worldStatus = demo ? () => [`the practice pad: ${practice.describe()}`] : undefined;
      });
      if (t.teacher) {
        const me = body(t.teacher);
        if (demo) handOut(t.teacher); else me.inventory = {};
        me.pos = practice.front;
        me.pads = demo ? [practice] : [];
        me.worldStatus = demo ? () => [`the practice pad: ${practice.describe()}`] : undefined;
      }
    },
  };
  return [...(t.preTest ? [test("pre")] : []), lesson, test("post")];
}

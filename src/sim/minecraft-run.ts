import { randomBytes } from "node:crypto";
import { join } from "node:path";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { BEACON_DEFAULTS, BeaconConfig, Vec, Zone, roomTags, solidBlocksOnLine } from "../world/beacons.js";
import { BeaconRecorder } from "./beacon-recorder.js";
import { env, simHome } from "../env.js";
import { LlmBackend } from "../llm/backend.js";
import { MinecraftBody } from "../world/minecraft/body.js";
import { Grove, groundY } from "../world/minecraft/grove.js";
import { health, keep, rcon, reset, restore, skinsDir, snapshot, stagedFor, up } from "../world/minecraft/server.js";
import { RunLog } from "./log.js";
import { type Taping, startTape } from "../filming/tape.js";
import { judgeRun } from "../judge/metrics.js";
import { analyzeRun } from "../analysis/index.js";
import { AgentSummary, Phase, type RunControl, runScenario } from "./run.js";
import { Scenario } from "./scenario.js";
import { Pad, WOOL } from "../world/minecraft/pad.js";
import { MinecraftExamRoom } from "../world/minecraft/exam-room.js";
import { briefs, padView, skillFor } from "./teach.js";
import { HumanRecorder } from "./humans.js";
import { PeopleRules } from "./people.js";
import { type Hand, needsFurnace } from "./project.js";
import { type Sign, groundsCommands, kitAnswers, mergeSigns, roomTitle, signsAlong } from "./kit.js";
import { type PlacedPatch, gatherable, groundsBoxes, groundsRecord, inBuilding, placeGrounds, refillMinecraft } from "../world/grounds.js";
import { smokeCheck } from "./smoke.js";
import { RECIPES } from "../world/recipes.js";
import { tourStops } from "./presentation.js";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { diffusionBriefs, diffusionSetup, homes } from "./diffusion.js";
import { type PlacedBuilding, type PlacedRoom, buildingRecord, namedRoomsOf, placeAll, planBoxes, planZones, standingSpot, worldZones, roomNameAt } from "../world/buildings.js";
import { forServer, putBack, raiseBoxes, withLoaded } from "../world/minecraft/buildings.js";
import { routesFor } from "../world/minecraft/routes.js";
import { watchHits } from "../world/minecraft/hits.js";
import { outfitCommands } from "../world/minecraft/outfit.js";
import { StuckError, StuckWatch } from "./stuck.js";
import { appetiteSeconds, keepDays, setNature, welcomePeople } from "./wild.js";
import { HOME_BLOCKS, VillageRules } from "./village-rules.js";
import { type Village, WALKS_AT, ageOn, foundVillage } from "./village.js";
import { drawSecrets, secretWords } from "../world/secrets.js";
import { shelter } from "../world/shelter.js";
import { CallCapReached } from "../llm/call-cap.js";
import { Company } from "./company.js";
import { Guests } from "./guests.js";
import { onStop } from "./on-stop.js";
import { here } from "../world/minecraft/which.js";
import { watchSmoothness } from "./smoothness.js";
import { skinCommands, skinProfiles } from "../world/minecraft/skins.js";
import { allowListCommands, connections, gatewayDown, gatewayUp, isBedrock, parseAllowList, xboxSignIn } from "../world/minecraft/gateway.js";

export interface MinecraftRunOptions {
  scenario: Scenario;
  scenarioSha256: string;
  backend: LlmBackend;
  agentBackends?: Record<string, LlmBackend>;
  /** Short label for the run id, e.g. the backend's CLI name. */
  label: string;
  seed: number;
  freshWorld: boolean;
  /** The village whose next chapter this run is (src/sim/village-run.ts); an open-world run without one founds its own. */
  village?: Village;
  /** Where people play: saves the village as it is at a sunrise, the run going on (src/sim/village-run.ts). */
  save?: (day: number, run: { runId: string; center?: { x: number; z: number }; saveLives: () => void }) => Promise<void>;
  /** Go on when the world holds someone fast (src/sim/stuck.ts), and only log it. Where people play it always does. */
  pastStuck?: boolean;
  /** Restore this world snapshot before the run, so every run from it starts identical. */
  snapshot?: string;
}

export interface MinecraftRunResult { runId: string; dir: string; summaries: AgentSummary[]; center?: { x: number; z: number };
  /** People played, and it ended before its last day: they had left, or the calls were spent. */
  closed?: boolean }

/** One run in the Minecraft world: join, set up, place, run every agent, leave. */
export async function runInMinecraft(o: MinecraftRunOptions): Promise<MinecraftRunResult> {
  const { scenario } = o;
  if (o.snapshot && o.freshWorld) throw new Error("choose a snapshot or a fresh world, not both");
  const staged = o.snapshot ? stagedFor(o.snapshot) : undefined;
  if (staged && staged.scenario !== scenario.id) throw new Error(`snapshot ${o.snapshot} was staged for ${staged.scenario}, not ${scenario.id}`);
  const snapshotHash = o.snapshot ? await restore(o.snapshot, scenario.humans.length ? "people" : "agents") : undefined;
  if (scenario.battery) throw new Error("the battery runs in the text twin only for now (docs/battery.md): --setting text");
  if (scenario.course) throw new Error("a course runs in the text twin only for now (docs/course.md): --setting text");
  if (scenario.chain) throw new Error("a transmission chain runs in the text twin only for now (docs/chains.md): --setting text");
  // People in the open world change the land for good: they start from a saved world, never from what the last run left.
  if (scenario.wild && !o.snapshot && !o.freshWorld) throw new Error("the open world starts from a saved world: --world base (or --reset)");
  if (o.freshWorld) await reset();
  // The server a person's game deserves, unless someone is on it already: a restart would throw them out.
  if (scenario.humans.length && !o.snapshot && health() === "healthy" && /\b0 of a max\b/.test(rcon("list"))) await up("people");
  if (health() !== "healthy") throw new Error("the Minecraft server is not running: pnpm mc:up");

  const t0 = Date.now();
  const stamp = new Date(t0).toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const runId = `${stamp}-${scenario.id}-${o.label}-s${o.seed}-${randomBytes(2).toString("hex")}`;
  const log = new RunLog(join(simHome(), "runs", runId), t0);
  const version = env("MINECRAFT_VERSION", "1.21.1");

  const bodies: MinecraftBody[] = [];
  let humans: HumanRecorder | undefined, village: VillageRules | undefined;
  // A body the server drops ends the run: the rest would go on beside a body that no longer acts
  // (three agents timed out during a slow campus build and the run went on, 2026-12-20).
  let lost: Error | undefined, leaving = false, onLost = (_: Error) => {};
  const alive = () => { if (lost) throw lost; };
  let buildings: Awaited<ReturnType<typeof raise>> | undefined;
  let grounds: Awaited<ReturnType<typeof raiseGrounds>> | undefined;
  let exam: Awaited<ReturnType<typeof raiseExamRoom>> | undefined;
  let tape: Taping | undefined;
  let calm = () => {}, calmStop = () => {};
  const control: RunControl = { removed: new Set<string>() };
  // A world people play in mends itself and goes on; one of agents alone stops at a fault, and its deaths are final (docs/wild.md, "Playing in it").
  const playing = !!scenario.wild && scenario.humans.length > 0;
  let saving: Promise<void> = Promise.resolve();
  const switchPeople = scenario.humans.filter(isBedrock);
  if (scenario.record && switchPeople.length) throw new Error("a run with a Switch player is not recorded: its allow-list holds the run's own names alone");
  const dressed = new Set<string>();
  // A signal skips the finally: the gateway and the allow-list would stay up (twice by 2026-12-24).
  // The world is in memory: what people did in it goes on the disk as the run ends, not only when the server is taken down.
  const keepWorld = () => { try { keep(); } catch (e) { console.error(`the world was not put on the disk: ${(e as Error).message}`); } };
  const stopHandled = scenario.humans.length ? onStop(() => { if (switchPeople.length) closeGateway(log); keepWorld(); }) : () => {};
  try {
    await openGateway(scenario, switchPeople, log);
    wearSkins(scenario, log);
    // Before anyone is back in it: the server rests peaceful, which feeds whoever joins.
    if (scenario.wild && staged) { calm = setNature(rcon, log, { ...scenario.wild, goesOn: true }); calmStop = onStop(calm); }
    for (const a of scenario.agents) {
      bodies.push(await MinecraftBody.connect({ username: a.name, host: "127.0.0.1", port: here().port, version, t0, wild: !!scenario.wild, returns: playing }));
      bodies.at(-1)!.hearing = scenario.hearing;
      bodies.at(-1)!.bot.once("end", (reason) => {
        if (leaving || lost || control.removed.has(a.name)) return;
        lost = new Error(`${a.name} lost its connection to the server (${reason}): the run stops`);
        log.event({ type: "setup", command: `connection ${a.name}`, output: lost.message });
        onLost(lost);
      });
      log.event({ type: "join", agent: a.name });
      await new Promise((r) => setTimeout(r, 500));
    }
    // People are held to the run's bank and rules through the same engine code as the agents.
    const people = scenario.humans.length ? new PeopleRules({
      open: !!scenario.wild,
      names: scenario.humans, log, rcon, record: (n, a, r) => humans!.record(n, a, r),
      agentsAt: () => bodies.flatMap((b) => b.bot.entity ? [{ name: b.name, ...b.bot.entity.position }] : []),
      travel: scenario.travel, pathFor: (from, to) => bodies[0].pathBetween(from, to),
      ...(scenario.days?.presentation && scenario.institution ? { tour: tourStops(scenario.institution.timetable).map((t) => t.room) } : {}),
    }) : undefined;
    if (people) for (const b of bodies) b.hears = people.hears;
    // A team project's pieces change hands at once: tossed, they went to whoever stood nearest (src/world/minecraft/body.ts).
    // In the open world too: a loaf tossed to a child went to whoever stood nearest.
    if (scenario.project || scenario.wild) for (const b of bodies) b.handOver = (to, item, n) => { rcon(`clear ${b.name} ${item} ${n}`); rcon(`give ${to} ${item} ${n}`); };
    humans = people ? new HumanRecorder({ humans: scenario.humans, bots: bodies.map((b) => b.bot), log, t0, rcon, sayRadius: scenario.hearing?.sayRadius, rules: people, onSaid: (from, text, heard) => village?.heard(from, text, heard) }) : undefined;
    if (humans) {
      const { port } = here();
      const missing = await humans.waitForAll(scenario.humanJoinSeconds, (m) => {
        const java = m.filter((n) => !isBedrock(n)), bedrock = m.filter(isBedrock);
        if (java.length) console.log(`waiting for ${java.join(", ")} to join localhost:${port} (Minecraft ${version}, multiplayer, direct connection)`);
        if (bedrock.length) console.log(`waiting for ${bedrock.join(", ")} to join from the Switch (Minecraft -> Play -> Friends -> the world, under Joinable Friends)`);
        const signIn = bedrock.length ? xboxSignIn() : undefined;
        if (signIn) console.log(`  first, the world's Xbox account signs in once (not your own account): ${signIn}`);
      }, !!scenario.wild);
      // In the open world whoever is not here yet arrives later.
      if (missing.length && (!scenario.wild || missing.length === scenario.humans.length)) throw new Error(`${missing.join(", ")} did not join within ${scenario.humanJoinSeconds} s`);
      console.log(`${humans.online().join(", ")} joined: the run starts`);
    }
    if (staged) log.event({ type: "setup", command: `staged snapshot ${o.snapshot}: agents rejoin where it left them` });
    // A run stopped short in the open world leaves the server on hard: everyone else's is peaceful.
    if (scenario.wild && !staged) { calm = setNature(rcon, log, scenario.wild); calmStop = onStop(calm); }
    else if (!scenario.wild && !/peaceful/i.test(rcon("difficulty"))) rcon("difficulty peaceful");
    const center = staged ? staged.center : await place(scenario, log);
    const built = scenario.wild && center ? await settle(scenario, center, bodies, !staged, o.village, log) : undefined;
    if (built && o.village) o.village.door ??= built;
    const door = built ?? o.village?.door;
    buildings = scenario.buildings ? await raise(scenario, center, bodies, log, version) : undefined;
    grounds = scenario.grounds ? await raiseGrounds(scenario, center, bodies, buildings?.placed ?? [], log) : undefined;
    const routes = buildings && routesFor(buildings.placed, version, (line) => log.event({ type: "setup", command: "routes", output: line }));
    const inRoom = (p: { x: number; y: number; z: number }) => roomNameAt(buildings!.placed, p);
    for (const b of bodies) { b.routes = routes; if (buildings) b.sameRoom = (p, q) => inRoom(p) === inRoom(q); }
    const zones = center ? worldZones(scenario.zones, center, (x, z) => groundY(bodies[0].bot, x, z), buildings?.placed ?? []) : [];
    // A building's walls mark its zone, and rooms are within walls: the rest are fenced for people to see.
    if (people) await markZones(people, zones.filter((z) => !z.boxes && !buildings?.placed.some((b) => b.name === z.name)), bodies[0].bot, log);
    const tables = scenario.project ? projectTables(scenario.project.rooms, needsFurnace(scenario.project), new Map([...namedRoomsOf(buildings?.placed ?? [])].map(([n, { room }]) => [n, room])), log) : undefined;
    if (people && !scenario.wild) {
      const placed = buildings?.placed ?? [];
      const rooms = new Map([...namedRoomsOf(placed)].map(([n, { room }]) => [n, room]));
      const signs = await waySigns(scenario, rooms, bodies[0], log);
      people.setPlaces({ buildings: placed, homes: scenario.days?.homes ?? {}, rooms, signs, tables });
    }
    // A team project's pieces and a meal are handed by these, in the run and in the smoke check before it.
    const hand: Hand = (name, give, take) => {
      for (const [item, n] of Object.entries(take)) rcon(Number.isFinite(n) ? `clear ${name} ${item} ${n}` : `clear ${name} ${item}`);
      for (const [item, n] of Object.entries(give)) rcon(`give ${name} ${item} ${n}`);
    };
    const giveFood = async (name: string, items: Record<string, number>) => {
      const body = bodies.find((b) => b.name === name);
      const has = () => body?.bot.inventory.items().reduce((n, i) => n + (i.name in items ? i.count : 0), 0) ?? 0, had = has();
      for (const [item, n] of Object.entries(items)) rcon(`give ${name} minecraft:${item} ${n}`);
      // An agent's next look must see the food: wait for its client to hear of it.
      for (let i = 0; body && i < 30 && has() === had; i++) await sleep(100);
    };
    if (grounds) await smokeBeforeRun(scenario, bodies.at(-1)!, grounds, hand, giveFood, namedRoomsOf(buildings?.placed ?? []), log);
    exam = scenario.exam ? await raiseExamRoom(scenario, center, bodies, !!grounds, log) : undefined;
    const seasons = scenario.commons ? await startSeasons(scenario, center, bodies, log) : undefined;
    const phases = scenario.teach ? await teachPhases(scenario, center, bodies, log) : scenario.diffusion ? await diffusionPhases(scenario, center, bodies, log) : undefined;
    // Last, so the tape opens on the scene as the run finds it. A run asked to be recorded that cannot be does not start.
    if (scenario.record) tape = await startRecording(center ?? bodies[0].where(), bodies[0].bot, log, t0);
    alive();
    humans?.start();
    // Hits between players are seen, heard or felt by the bodies near them, and judged by no rule (src/world/hits.ts).
    const stopHits = watchHits(bodies, log);
    const beacons = scenario.beacons ? startBeacons(scenario, zones, bodies, log, o.seed, t0) : undefined;
    const guests = playing ? new Guests(Date.now, scenario.hearing?.sayRadius ?? 16) : undefined, company = new Company(Date.now);
    village = scenario.wild ? villageRules(o.village ?? foundVillage(scenario, o.seed), scenario, bodies, hand, log, guests) : undefined;
    const upAndAbout = () => bodies.filter((b) => !control.removed.has(b.name) && !village!.away(b.name));
    /** Puts a villager on free ground by the shelter's door, or beside another when no door is known. */
    const bring = (b: MinecraftBody) => {
      b.halt();
      const to = door ?? upAndAbout().find((x) => x !== b)?.where();
      if (!to) return;
      const c = `spreadplayers ${Math.floor(to.x)} ${Math.floor(to.z)} 0 3 under ${Math.floor(to.y) + 1} false ${b.name}`, output = rcon(c);
      log.event({ type: "setup", command: c, output });
      if (!/^Spread/i.test(output)) rcon(`tp ${b.name} ${to.x} ${to.y} ${to.z}`);
    };
    const sunrise = () => {
      for (const name of village!.rise()) {
        const b = bodies.find((x) => x.name === name)!;
        rcon(`gamemode survival ${name}`);
        bring(b);
        b.forget();
        rcon(`effect give ${name} hunger ${WAKES_HUNGRY}`);
        log.event({ type: "world", wild: "returned", agent: name });
      }
    };
    const save = (day: number) => {
      if (!o.save) return;
      keepRest(o.village, bodies);
      saving = o.save(day, { runId, center, saveLives: () => control.saveLives?.() })
        .then(() => log.event({ type: "world", wild: "saved", day }), (e: Error) => { console.error(`the sunrise of day ${day} was not saved: ${e.message}`); log.event({ type: "error", where: "save", message: e.message }); });
    };
    const stopDays = scenario.wild ? keepDays(scenario.wild, {
      morning: (day) => village!.morning(day), died: (name, day, said) => village!.died(name, day, said),
      ...(playing ? { fell: (name: string, day: number, said: string) => { rcon(`gamemode spectator ${name}`); village!.fell(name, day, said); }, sunrise, save, enough: () => company.gone() || village!.spent } : {}),
      people: bodies, removed: control.removed, log,
      time: () => Math.max(...bodies.filter((b) => !control.removed.has(b.name)).map((b) => b.bot.time.time), 0),
      every: (ms, f) => { const timer = setInterval(f, ms); return () => clearInterval(timer); },
    }).stop : () => {};
    const stopWelcome = scenario.wild && humans ? welcomePeople({
      online: () => humans!.online(), agentsAlive: () => bodies.filter((b) => !control.removed.has(b.name) && (village!.spent || !village!.away(b.name))).length,
      came: (n) => guests?.came(n), left: (n) => guests?.left(n), looked: (online) => company.seen(online),
      door: () => door ?? bodies.find((b) => !control.removed.has(b.name))?.where() ?? bodies[0].where(),
      rcon, log, every: (ms, f) => { const timer = setInterval(f, ms); return () => clearInterval(timer); },
    }) : () => {};
    const smooth = scenario.humans.some(isBedrock) ? watchSmoothness({ connections, rcon, log, every: (ms, f) => { const timer = setInterval(f, ms); return () => clearInterval(timer); } }) : undefined;
    const appetite = scenario.wild?.appetite, hungers = appetite ? setInterval(() => {
      for (const n of [...bodies.map((b) => b.name).filter((n) => !control.removed.has(n)), ...humans?.online() ?? []]) rcon(`effect give ${n} hunger ${appetiteSeconds(appetite)} 0 true`);
    }, 60_000) : undefined;
    const died = new Promise<never>((_, reject) => { onLost = (e) => { for (const b of bodies) control.removed.add(b.name); reject(e); }; });
    if (village) {
      const watch = new StuckWatch(), told = new Set<string>();
      village.tried = (name, action, r, t) => {
        const fault = watch.saw({ agent: name, action, ok: r.ok, message: r.message, at: bodies.find((b) => b.name === name)!.bot.entity.position, t });
        if (!fault || (!playing && told.has(name))) return;
        told.add(name);
        log.event({ type: "world", wild: "stuck", agent: name, fault: fault.fault });
        if (playing) {
          watch.freed(fault.who);
          const held = upAndAbout().find((b) => b.name === fault.who); // a person finds their own way
          if (held) { bring(held); held.sees("you were stuck, and found your way back to the shelter's door"); log.event({ type: "world", wild: "freed", agent: held.name }); }
        } else if (!o.pastStuck) onLost(new StuckError(fault.fault));
      };
    }
    const summaries = await Promise.race([died, runScenario({ control,
      scenario, scenarioSha256: o.scenarioSha256, backend: o.backend, agentBackends: o.agentBackends, bodies, log, runId, seed: o.seed, t0,
      world: { kind: "minecraft", version, worldSeed: env("MINECRAFT_SEED", "sim-society-0"), freshWorld: o.freshWorld, snapshot: o.snapshot, snapshotHash,
        ...(buildings ? { buildings: buildings.records } : {}) },
      phases, people, village,
      // With its calls spent a run of agents alone ends in an error; people are told, and have until the sunrise.
      ...(playing ? { wrapBackend: (_: string, b: LlmBackend): LlmBackend => ({ id: b.id, complete: (req) => b.complete(req).catch((e: unknown) => {
        if (!(e instanceof CallCapReached)) throw e;
        if (!village!.spent) {
          village!.spent = true;
          log.event({ type: "world", wild: "spent", why: e.message });
          rcon(`tellraw @a ${JSON.stringify({ text: "[World] The villagers are worn out and rest from now on. This world is saved and closes at the next sunrise.", color: "gold" })}`);
        }
        throw new Error(e.message);
      }) }) } : {}),
      // The schedule's lines reach everyone but people who see it on the kit's panels (Álvaro, 2026-12-21).
      announce: (text, kind) => { if (!(kind === "schedule" && people?.announceSchedule(worldText(text)))) announce(text); },
      dress: (name, outfit) => { for (const c of outfitCommands(name, outfit)) rcon(c); dressed.add(name); },
      zones,
      buildings: scenario.buildings?.describe ? buildings?.placed : undefined,
      grounds: grounds?.placed,
      refillGrounds: grounds?.refill,
      examRoom: exam?.room,
      moveTo: async (name, p) => {
        const body = bodies.find((b) => b.name === name);
        body?.halt(); // a walk going on would take it back the way it came
        rcon(`tp ${name} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
        // An agent's next look must see where it was moved: wait for its client to hear of the move.
        for (let i = 0; body && i < 30 && body.bot.entity.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) > 1; i++) await sleep(100);
      },
      hand,
      // The plugin keeps each food bar where it is but for eating and drains (peaceful would refill it); hungry, one walks slowly.
      foodBars: {
        hold: (name, level) => {
          const out = rcon(`simkit food ${name} ${level ?? "-"}`);
          if (out !== "ok") log.event({ type: "error", agent: name, where: "hunger", message: `simkit food: ${out}` });
        },
        drain: (name, n) => {
          const out = rcon(`simkit food ${name} drain ${n}`), m = /^food=(\d+)$/.exec(out.trim());
          if (!m) log.event({ type: "error", agent: name, where: "hunger", message: `simkit food drain: ${out}` });
          return m ? Number(m[1]) : undefined;
        },
        give: giveFood,
        slow: (name, slow) => { rcon(slow ? `effect give ${name} minecraft:slowness infinite 0 true` : `effect clear ${name} minecraft:slowness`); },
      },
    })]);
    stopDays();
    keepRest(o.village, bodies);
    await saving;
    stopWelcome();
    for (const line of smooth?.() ?? []) console.log(line);
    clearInterval(hungers);
    seasons?.end();
    beacons?.end();
    stopHits();
    if (humans) {
      // People join the summary as agents do, marked human, so the judge grades them too.
      const people = humans.end();
      const path = join(log.dir, "summary.json");
      const summary = JSON.parse(readFileSync(path, "utf8"));
      summary.agents.push(...people);
      log.writeJson("summary.json", summary);
    }
    log.writeJson("judge.json", judgeRun(log.dir));
    log.writeJson("analysis.json", analyzeRun(log.dir));
    return { runId, dir: log.dir, summaries, center, closed: playing && (company.gone() || village!.spent) };
  } finally {
    leaving = true;
    await saving;
    if (tape) { await tape.stop(); log.event({ type: "setup", command: "recording", output: `${tape.packets()} packets` }); }
    // First, as what comes next takes back things a person has with them: the kit, an outfit.
    try { exam?.room.close(); } catch { /* the server is gone */ }
    for (const n of dressed) for (const c of outfitCommands(n)) try { rcon(c); } catch { /* gone */ }
    humans?.end();
    for (const b of bodies) b.quit();
    if (scenario.wild) await sleep(500); // gone before the server is peaceful again: they keep the hunger they had
    calmStop();
    try { calm(); } catch { /* the server is gone */ }
    exam?.remove();
    grounds?.remove();
    buildings?.remove();
    stopHandled();
    if (switchPeople.length) closeGateway(log);
    if (scenario.humans.length) keepWorld();
  }
}

/** The hunger one wakes with after a death: seconds and strength of Minecraft's effect, about half a food bar. */
const WAKES_HUNGRY = "6 100 true";

/** What each body keeps for the village's next chapter. */
function keepRest(village: Village | undefined, bodies: MinecraftBody[]): void {
  for (const p of village?.people ?? []) {
    const kept = p.died ? undefined : bodies.find((b) => b.name === p.name)?.rest();
    if (kept) p.rest = kept;
  }
}

/**
 * Where people are as the open world begins or goes on. As it begins, each village's shelter is built at its spot and its
 * people stand before the door. As it goes on, everyone is where they were; a child who can now walk, or one come from
 * elsewhere, appears beside its parents or the first person here. Returns the first shelter's door as it begins.
 */
async function settle(scenario: Scenario, center: { x: number; z: number }, bodies: MinecraftBody[], begins: boolean, village: Village | undefined, log: RunLog): Promise<{ x: number; y: number; z: number } | undefined> {
  let door: { x: number; y: number; z: number } | undefined;
  const run = (c: string) => { const output = rcon(c); log.event({ type: "setup", command: c, output }); return output; };
  const eye = bodies[0].bot;
  if (begins) for (const v of scenario.wild!.villages) {
    const at = { x: center.x + v.x, z: center.z + v.z };
    // The land there is loaded once someone stands on it.
    for (const n of v.people) run(`spreadplayers ${at.x} ${at.z} 1 4 false ${n}`);
    await sleep(3000);
    const near = bodies.find((b) => v.people.includes(b.name))!.bot;
    if (!v.shelter) continue;
    const s = shelter(at, groundY(near, at.x, at.z), v.people.length, scenario.wild!.loaves * (v.people.length + scenario.humans.length));
    door ??= s.door;
    for (const c of s.commands) run(c);
    v.people.forEach((n, i) => run(`tp ${n} ${s.door.x + (i % 6) - 2.5} ${s.door.y} ${s.door.z + 0.5 - Math.floor(i / 6)}`));
    run("kill @e[type=item]");
    await sleep(2000);
  }
  const day = Math.floor(eye.time.time / 24000) + 1;
  for (const p of begins ? [] : village?.people ?? []) {
    const body = bodies.find((b) => b.name === p.name), comes = p.arrived === day || (p.parents && ageOn(p, day) === WALKS_AT);
    if (!body || !comes) continue;
    const by = p.parents?.find((n) => bodies.some((b) => b.name === n)) ?? bodies.find((b) => b !== body)?.name;
    run(`gamemode survival ${p.name}`);
    run(`clear ${p.name}`);
    run(by ? `tp ${p.name} ${by}` : `spreadplayers ${center.x} ${center.z} 1 8 false ${p.name}`);
  }
  await sleep(1000);
  for (const b of bodies) {
    b.forget();
    const kept = begins ? undefined : village?.people.find((p) => p.name === b.name)?.rest;
    if (kept) b.recall(kept);
  }
  return door;
}

/** The rules of a village for this run's bodies, with its secrets drawn. */
function villageRules(village: Village, scenario: Scenario, bodies: MinecraftBody[], hand: Hand, log: RunLog, guests?: Guests): VillageRules {
  const secrets = scenario.wild!.secrets ? drawSecrets(scenario.wild!.secrets.seed, scenario.wild!.secrets.count) : [];
  if (secrets.length) log.event({ type: "world", village: "secrets", secrets: secrets.map((s) => ({ ...s, words: secretWords(s) })) });
  const body = (n: string) => bodies.find((b) => b.name === n);
  return new VillageRules(village, {
    held: (n) => body(n)?.held() ?? {}, hand,
    bedsNear: (n) => body(n)?.bedsNear(HOME_BLOCKS) ?? 0,
    peopleNear: (n) => { const me = body(n)?.where(); return me ? bodies.filter((b) => { const p = b.where(); return Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) <= HOME_BLOCKS; }).length : 0; },
    end: (n) => { rcon(`kill ${n}`); },
    size: (n, k) => { rcon(`attribute ${n} minecraft:generic.scale base set ${k}`); },
    asleep: (n) => body(n)?.bot.isSleeping ?? false,
    where: (n) => body(n)?.where(),
    show: (n, what) => {
      const doer = body(n), saw = doer ? bodies.filter((b) => b !== doer && b.bot.health > 0 && b.bot.game.gameMode !== "spectator" && !b.bot.isSleeping && b.hasInSight(doer.where())) : [];
      for (const b of saw) b.sees(what);
      return saw.map((b) => b.name);
    },
    now: () => Math.max(...bodies.map((b) => b.bot.time.time)),
  }, log, secrets, scenario.hearing?.sayRadius, scenario.hearing?.whisperRadius, guests);
}

/** The recorder stands over the middle of the scene; one that breaks off later is told, and the run goes on. */
function startRecording(center: { x: number; z: number }, eye: Bot, log: RunLog, t0: number): Promise<Taping> {
  return startTape({
    dir: log.dir, port: here().port, t0, rcon, at: { x: center.x, y: groundY(eye, Math.floor(center.x), Math.floor(center.z)) + 12, z: center.z },
    lost: (why) => { console.error(`the recording broke off: ${why}`); log.event({ type: "error", where: "recording", message: why }); },
  });
}

/**
 * People on a Switch come in through the gateway (src/world/minecraft/gateway.ts), and while it is up
 * the research server admits only this run's agents and people. A run with no one on a Switch closes
 * a gateway a stopped run left open, before it lifts the allow-list.
 */
async function openGateway(scenario: Scenario, switchPeople: string[], log: RunLog): Promise<void> {
  if (!switchPeople.length) {
    gatewayDown();
    rcon("whitelist off");
    return;
  }
  const names = [...scenario.agents.map((a) => a.name), ...scenario.humans];
  for (const c of allowListCommands(parseAllowList(rcon("whitelist list")), names)) rcon(c);
  log.event({ type: "setup", command: "allow-list", output: names.join(", ") });
  console.log("Opening the gateway for the Switch (first time: a minute or two to download it)...");
  await gatewayUp();
  log.event({ type: "setup", command: "gateway", output: `open for ${switchPeople.join(", ")}` });
}

function closeGateway(log: RunLog): void {
  try {
    gatewayDown();
    rcon("whitelist off");
    log.event({ type: "setup", command: "gateway", output: "closed" });
  } catch (e) {
    console.error(`closing the gateway: ${(e as Error).message} (docker compose -f infra/minecraft/gateway.compose.yml down)`);
  }
}

/**
 * Signs at the turns of each person's daily walk, from home through the rooms of the timetable and home again,
 * along the paths a body's pathfinder plans (src/sim/kit.ts, signsAlong): shown to people only, by the kit.
 */
async function waySigns(scenario: Scenario, rooms: Map<string, PlacedRoom>, eye: MinecraftBody, log: RunLog): Promise<Sign[]> {
  const stops = tourStops(scenario.institution?.timetable ?? []).map((t) => t.room);
  if (!stops.length) return [];
  const walks = new Map<string, [string, string]>();
  for (const p of scenario.humans) {
    const home = scenario.days?.homes[p];
    const route = [...(home ? [home] : []), ...stops, ...(home ? [home] : [])];
    for (let i = 1; i < route.length; i++) walks.set(`${route[i - 1]}>${route[i]}`, [route[i - 1], route[i]]);
  }
  const signs: Sign[] = [];
  for (const [from, to] of walks.values()) {
    const a = rooms.get(from), b = rooms.get(to);
    if (!a || !b) continue;
    const path = await eye.pathBetween(a.entry, b.entry, 5000);
    if (path) signs.push(...signsAlong(path, roomTitle(to)));
    log.event({ type: "setup", command: `signs ${from} to ${to}`, output: path ? `${path.length} steps` : "no way found" });
  }
  return mergeSigns(signs);
}

/**
 * A crafting table in each team room of a project (src/sim/project.ts), and a furnace when a quest smelts, on the
 * floor two or three steps from where walks into the room end, away from its doors, on cells that are air. Inside
 * the building, so they go when the building is put back.
 */
function projectTables(teamRooms: readonly string[], furnace: boolean, rooms: Map<string, PlacedRoom>, log: RunLog): Map<string, { x: number; y: number; z: number }> {
  const tables = new Map<string, { x: number; y: number; z: number }>();
  for (const name of teamRooms) {
    const room = rooms.get(name);
    if (!room) continue;
    const e = room.entry, spots = tableSpots(room);
    for (const block of furnace ? ["crafting_table", "furnace"] : ["crafting_table"]) {
      let placed: string | undefined;
      while (spots.length && !placed) {
        const c = spots.shift()!;
        if (/changed/i.test(rcon(`setblock ${c.x} ${c.y} ${c.z} ${block} keep`))) {
          placed = `${c.x} ${c.y} ${c.z}`;
          if (block === "crafting_table") tables.set(name, c);
        }
      }
      log.event({ type: "setup", command: `${block.replace("_", " ")} in ${name}`, output: placed ? `at ${placed}, the entry at ${e.x} ${e.y} ${e.z}` : "no free cell near the entry" });
    }
  }
  return tables;
}

/** Where a team room's crafting table may stand, best first: its own floor cells 2 to 3 steps from the entry, none beside a door. */
export function tableSpots(room: PlacedRoom): { x: number; y: number; z: number }[] {
  const e = room.entry, out: { x: number; y: number; z: number; d: number }[] = [];
  for (const [x1, y1, z1, x2, y2, z2] of room.boxes) {
    if (e.y < y1 || e.y > y2) continue;
    for (let x = x1; x <= x2; x++) for (let z = z1; z <= z2; z++) {
      const d = Math.abs(x - e.x) + Math.abs(z - e.z);
      if (d < 2 || d > 3) continue;
      if (room.doorCells.some((c) => Math.abs(c.x - x) + Math.abs(c.z - z) <= 2)) continue;
      out.push({ x, y: e.y, z, d });
    }
  }
  return out.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z).map(({ x, y, z }) => ({ x, y, z }));
}

/**
 * Fences the zones for people to see, after the buildings (a building's walls already mark its zone), and
 * puts the fences' undo ahead of the buildings' in UNDO_FILE: taken down first, as people.end() does.
 */
async function markZones(people: PeopleRules, zones: Zone[], eye: Bot, log: RunLog): Promise<void> {
  await people.markZones(zones, async (boxes) => (await raiseBoxes(boxes, eye, rcon)).undo, (x, z) => groundY(eye, x, z, true));
  if (!people.unmarkCommands.length) return;
  undoFirst(log, people.unmarkCommands);
}

/** The commands that put back what a run's buildings and zone fences changed, in its run folder (`pnpm sim unbuild`). */
export const UNDO_FILE = "buildings-undo.txt";

/**
 * Builds the scenario's buildings on their zones, each floor at the ground's height under its zone's
 * middle, and moves every agent standing on a footprint onto its floor. Every block the build changes
 * is read first; remove() puts them back at the end of the run or on Ctrl-C, and UNDO_FILE keeps the
 * commands for a run that was killed.
 */
async function raise(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], log: RunLog, version: string) {
  const b = scenario.buildings!;
  if (!center) throw new Error("buildings need a placement centre: the scenario's spread");
  const eye = bodies[0].bot;
  const placed = placeAll(b, planZones(scenario.zones, center), (x, z) => groundY(eye, x, z)).map((p) => {
    if (p.kind !== "schematic") return p;
    const { schematic, dropped } = forServer(p.schematic, version);
    if (Object.keys(dropped).length) log.event({ type: "setup", command: `schematic ${p.spec.schematic} for ${version}`, output: `unknown to this version, placed as air or without the state: ${JSON.stringify(dropped)}` });
    return { ...p, schematic };
  });
  const records = placed.map((p) => buildingRecord(p, b.build));
  log.event({ type: "world", buildings: records });
  if (!b.build || !placed.length) return { placed, records, remove: () => {} };
  const held = (body: MinecraftBody) => body.bot.inventory.items().reduce<Record<string, number>>((m, it) => ({ ...m, [it.name]: (m[it.name] ?? 0) + it.count }), {});
  const before = new Map(bodies.map((body) => [body.name, held(body)]));
  const { built, undo } = await raiseBoxes(placed.flatMap(planBoxes), eye, rcon);
  writeFileSync(join(log.dir, UNDO_FILE), undo.join("\n") + "\n");
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    process.off("SIGINT", interrupted);
    putBack(undo, rcon);
    log.event({ type: "world", buildings: "removed", commands: undo.length });
  };
  const interrupted = () => { remove(); process.exit(130); };
  process.once("SIGINT", interrupted);
  log.event({ type: "setup", command: `build ${placed.map((p) => p.name).join(", ")}`, output: `${built.length} fill commands; ${undo.length} to undo` });
  for (const body of bodies) {
    const at = body.where(), p = placed.find((q) => at.x >= q.x1 && at.x < q.x2 + 1 && at.z >= q.z1 && at.z < q.z2 + 1);
    if (!p) continue;
    const to = standingSpot(p, at);
    log.event({ type: "setup", command: `tp ${body.name}`, output: rcon(`tp ${body.name} ${to.x + 0.5} ${to.y} ${to.z + 0.5}`) });
  }
  await sleep(1500); // the clients receive the building
  // Its blocks going up are nothing anyone did: neither the chat they caused nor what they knocked loose
  // (seeds from the grass a campus was raised over, picked up where the agents stood, 2026-12-19).
  for (const body of bodies) body.forget();
  for (const p of placed) rcon(`kill @e[type=item,x=${p.x1 - 8},y=-64,z=${p.z1 - 8},dx=${p.x2 - p.x1 + 16},dy=384,dz=${p.z2 - p.z1 + 16}]`);
  for (const body of bodies) for (const [item, n] of Object.entries(held(body))) {
    const extra = n - (before.get(body.name)?.[item] ?? 0);
    if (extra > 0) log.event({ type: "setup", command: `clear ${body.name} ${item} ${extra}`, output: rcon(`clear ${body.name} ${item} ${extra}`) });
  }
  return { placed, records, remove };
}

/**
 * The grounds (src/world/grounds.ts): their patches raised beside the campus like a building, undone with it (and by
 * `pnpm mc:restore base`), their undo added to UNDO_FILE. The kit plugin then keeps every building whole, breaks a
 * grounds block by hand at once with its drop, and refuses placing (Grounds.java); without the kit the run stops, as
 * agents could gather nothing by hand. Every body is told where the buildings stand, so its collect leaves them be.
 */
async function raiseGrounds(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], buildings: readonly PlacedBuilding[], log: RunLog) {
  if (!center) throw new Error("grounds need a placement centre: the scenario's spread");
  const eye = bodies[0].bot;
  const placed = placeGrounds(scenario.grounds, center, (x, z) => groundY(eye, x, z), buildings);
  log.event({ type: "world", grounds: groundsRecord(placed) });
  const { built, undo } = await raiseBoxes(groundsBoxes(placed), eye, rcon);
  undoFirst(log, undo);
  log.event({ type: "setup", command: `grounds ${placed.map((p) => p.name).join(", ")}`, output: `${built.length} fill commands; ${undo.length} to undo` });
  for (const b of bodies) b.inBuilding = (p) => inBuilding(buildings, p);
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    try { rcon("simkit grounds off"); } catch { /* the server is gone */ }
    putBack(undo, rcon);
    log.event({ type: "world", grounds: "removed", commands: undo.length });
  };
  let status: string;
  try { status = rcon("simkit status"); } catch (e) { status = (e as Error).message; }
  if (!kitAnswers(status)) { remove(); throw new Error(`the grounds need the student kit plugin (pnpm mc:up builds it): ${status}`); }
  for (const c of groundsCommands(buildings)) {
    const out = rcon(c);
    if (out !== "ok") { remove(); throw new Error(`the student kit refused ${c}: ${out}`); }
  }
  // Each night every gathered block is put back where it is gone and no player stands, with the patches' chunks loaded.
  const cells = placed.flatMap(gatherable);
  const xs = cells.map((c) => c.x), zs = cells.map((c) => c.z);
  const refill = () => withLoaded({ x1: Math.min(...xs), z1: Math.min(...zs), x2: Math.max(...xs), z2: Math.max(...zs) }, rcon, () => {
    const r = refillMinecraft(cells, rcon);
    if (r.failed.length) log.event({ type: "setup", command: "grounds refill", output: `${r.failed.length} failed, the first: ${r.failed[0]}` });
    return { blocks: r.blocks, onPlayer: r.onPlayer };
  });
  return { placed, remove, refill };
}

/**
 * The exam's pads (src/world/minecraft/exam-room.ts), raised and undone like a building. The kit lets blocks be laid on their
 * slots alone; it is told of them when there are grounds, whose rules hold everywhere, or people, who could dig through a pad.
 */
async function raiseExamRoom(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], grounds: boolean, log: RunLog) {
  if (!center) throw new Error("an exam needs a placement centre: the scenario's spread");
  const room = new MinecraftExamRoom(scenario.exam!, center, bodies, rcon, scenario.humans, (e) => log.event(e));
  const { built, undo } = await raiseBoxes(room.boxes(), bodies[0].bot, rcon);
  undoFirst(log, undo);
  log.event({ type: "setup", command: "exam pads", output: `${built.length} fill commands; ${undo.length} to undo` });
  const kit = grounds || scenario.humans.length > 0;
  if (kit) for (const c of room.kitCommands()) {
    const out = rcon(c);
    if (out !== "ok") { putBack(undo, rcon); throw new Error(`the student kit refused ${c}: ${out} (pnpm mc:up rebuilds it)`); }
  }
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    process.off("SIGINT", interrupted);
    try { room.close(); if (kit && !grounds) rcon("simkit grounds off"); } catch { /* the server is gone */ }
    putBack(undo, rcon);
    log.event({ type: "world", exam: "pads removed", commands: undo.length });
  };
  // Ahead of the buildings' own, which ends the process.
  const interrupted = () => { remove(); if (!process.listenerCount("SIGINT")) process.exit(130); };
  process.prependOnceListener("SIGINT", interrupted);
  return { room, remove };
}

/** Puts undo commands ahead of those already in UNDO_FILE: what went up last comes down first. */
function undoFirst(log: RunLog, undo: readonly string[]): void {
  const file = join(log.dir, UNDO_FILE);
  writeFileSync(file, [...undo, ...(existsSync(file) ? readFileSync(file, "utf8").trim().split("\n") : [])].join("\n") + "\n");
}

/**
 * The smoke check (src/sim/smoke.ts) with a run's last agent, before the run starts: a run whose meal, quest pieces,
 * crafting or grounds do not work refuses to start, naming what failed. The item it makes is the first quest's that is
 * crafted both in the hand and at a table, and smelts nothing (two minutes hold no furnace's wait), from the inputs its
 * pieces hand out, in the first team room. The grounds are refilled after it.
 */
async function smokeBeforeRun(scenario: Scenario, body: MinecraftBody, grounds: { placed: PlacedPatch[]; refill: () => unknown }, hand: Hand, giveFood: (name: string, items: Record<string, number>) => Promise<void>, rooms: ReturnType<typeof namedRoomsOf>, log: RunLog) {
  const project = scenario.project, piece = project?.quests[0].pieces.find((p) => p.items && Object.keys(p.items).length);
  const at = (s: { item: string }) => RECIPES[s.item]?.at;
  const quest = project?.quests.find((q) => q.steps.some((s) => at(s) === "hand") && q.steps.some((s) => at(s) === "crafting_table") && !q.steps.some((s) => at(s) === "furnace"));
  const room = project?.rooms[0], entry = room ? rooms.get(room)?.room.entry : undefined;
  const items: Record<string, number> = {};
  for (const p of quest?.pieces ?? []) for (const [i, n] of Object.entries(p.items ?? {})) items[i] = (items[i] ?? 0) + n;
  const failed = await smokeCheck({
    body, patches: grounds.placed, rcon, log, timeoutMs: scenario.actionTimeoutSeconds * 1000,
    ...(scenario.hunger ? { meal: { give: giveFood, dish: scenario.hunger.dish } } : {}),
    ...(piece?.items ? { piece: { hand, items: piece.items } } : {}),
    ...(quest && room && entry ? { make: { room, at: entry, steps: quest.steps, items } } : {}),
  });
  log.event({ type: "setup", command: "smoke refill", output: JSON.stringify(grounds.refill()) });
  if (failed.length) throw new Error(`the smoke check failed, so the run does not start: ${failed.join("; ")}`);
}

/**
 * The roles' skins, for the people in the run to see, set before anyone logs in (src/world/minecraft/skins.ts).
 * Every run with the kit starts from no skins, so one run's never reaches the next.
 */
function wearSkins(scenario: Scenario, log: RunLog): void {
  let status: string;
  try { status = rcon("simkit status"); } catch { return; }
  if (!status.startsWith("people=")) return;
  const skins = scenario.humans.length ? scenario.institution?.skins ?? {} : {};
  const wearers = Object.entries(scenario.institution?.roles.assigned ?? {}).flatMap(([name, role]) => {
    const file = skins[role];
    if (!file) return [];
    if (existsSync(join(skinsDir(), file))) return [{ name, file }];
    // A skin is how a person sees the teacher, nothing a run depends on: without its picture, the run goes on and says so.
    const missing = `${name}'s skin ${file} is not in ${skinsDir()} (downloaded by hand: docs/playing-the-features.md); ${name} keeps a default skin`;
    console.log(missing);
    log.event({ type: "setup", command: "skins", output: missing });
    return [];
  });
  const everyone = [...scenario.agents.map((a) => a.name), ...scenario.humans];
  const cmds = skinCommands(skinProfiles(everyone, wearers));
  for (const c of cmds) {
    const out = rcon(c);
    if (out !== "ok") throw new Error(`the student kit refused ${c}: ${out}`);
  }
  if (wearers.length) log.event({ type: "setup", command: "skins", output: cmds.slice(1).join("; ") });
}

/** A World line as tellraw carries it: double quotes become single ones. */
const worldText = (text: string): string => text.replace(/"/g, "'");
/** The world says something in chat; agents hear it as from "World". */
const announce = (text: string): void => { rcon(`tellraw @a {"text":"[World] ${worldText(text)}"}`); };

/** Builds the grove and runs its seasons: regrowth and an announcement at each boundary. */
async function startSeasons(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], log: RunLog) {
  const c = scenario.commons!;
  if (!center) throw new Error("a commons needs a placement centre: the scenario's spread");
  // The grove sits beside where the agents were placed, so no agent stands where a tree grows.
  const groveCenter = { x: center.x + Math.ceil(((c.side - 1) * c.spacing) / 2) + 8, z: center.z };
  const grove = new Grove(c, groveCenter, rcon);
  const eye = bodies[0].bot;
  const y = groundY(eye, groveCenter.x, groveCenter.z);
  for (const output of grove.build(y)) log.event({ type: "setup", command: "build grove", output });
  await new Promise((r) => setTimeout(r, 1500)); // the clients receive the new trees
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
function startBeacons(scenario: Scenario, zones: Zone[], bodies: MinecraftBody[], log: RunLog, seed: number, t0: number) {
  const c: BeaconConfig = { ...BEACON_DEFAULTS, ...scenario.beacons };
  const eye = bodies[0].bot;
  const rooms = roomTags(zones, (x, z) => groundY(eye, x, z));
  const chest = (b: MinecraftBody): Vec => { const p = b.bot.entity.position; return { x: p.x, y: p.y + 1.2, z: p.z }; };
  const solid = (x: number, y: number, z: number) => eye.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  const rec = new BeaconRecorder(log, c, seed, t0, bodies.map((b) => ({ name: b.name, pos: () => chest(b) })), rooms, zones, (a, b) => solidBlocksOnLine(a, b, solid));
  rec.tick(Date.now() - t0);
  const timer = setInterval(() => rec.tick(Date.now() - t0), c.scanSeconds * 1000);
  return {
    end() {
      clearInterval(timer);
      rec.end(Date.now() - t0);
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
  if (!center) throw new Error("a teach-skill task needs a placement centre: the scenario's spread");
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
        me.worldStatus = () => [`your pad: ${padView(pad.read(me.bot), t.countedPad)}`];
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
  return [...(t.preTest ? [test("pre")] : []), lesson, test("post")];
}

/** The spread of a skill (src/sim/diffusion.ts): everyone where they were placed, then everyone tested alone at a pad. */
async function diffusionPhases(scenario: Scenario, center: { x: number; z: number } | undefined, bodies: MinecraftBody[], log: RunLog): Promise<Phase[]> {
  const d = scenario.diffusion!;
  if (!center) throw new Error("a diffusion needs a placement centre: the scenario's spread");
  const names = scenario.agents.map((a) => a.name);
  const b = diffusionBriefs(d, names);
  const eye = bodies[0].bot;
  const x0 = center.x + 10;
  const pads = new Map(names.map((n, i) => [n, new Pad(`test-${n}`, { x: x0, z: center.z + d.spacing * (i + 1) }, d.slots, rcon, b.skill.testGround)]));
  for (const p of pads.values())
    for (const output of p.build(groundY(eye, Math.round(p.center.x), p.origin.z))) log.event({ type: "setup", command: `build pad ${p.name}`, output });
  log.event({ type: "world", diffusion: "setup", ...diffusionSetup(d, names, b.skill) });
  const kinds = WOOL.slice(0, d.kinds);
  const mingle: Phase = {
    name: "mingle", seconds: d.mingleSeconds, agents: names, keepMemory: false,
    brief: (n) => (n === d.holder ? b.holder : b.other),
    actions: () => b.actions.mingle,
    before: async () => {
      if (d.homeSpacing === undefined) return;
      homes(names.length, d.homeSpacing).forEach((h, i) => {
        const x = Math.round(center.x + h.dx), z = Math.round(center.z + h.dz), y = groundY(eye, x, z) + 1;
        log.event({ type: "setup", command: `tp ${names[i]}`, output: rcon(`tp ${names[i]} ${x + 0.5} ${y} ${z + 0.5}`) });
      });
      await new Promise((r) => setTimeout(r, 1500)); // the clients see where they stand
    },
  };
  const test: Phase = {
    name: "test", seconds: d.testSeconds, agents: names, keepMemory: false,
    brief: () => b.test, actions: () => b.actions.test,
    before: async () => {
      for (const n of names) {
        const pad = pads.get(n)!, me = bodies.find((x) => x.name === n)!;
        pad.clear();
        rcon(`clear ${n}`);
        for (const k of kinds) rcon(`give ${n} ${k} ${d.slots}`);
        const f = pad.front;
        log.event({ type: "setup", command: `tp ${n}`, output: rcon(`tp ${n} ${f.x + 0.5} ${f.y} ${f.z + 0.5}`) });
        me.pads = [pad];
        me.worldStatus = () => [`your pad: ${padView(pad.read(me.bot), d.countedPad)}`];
      }
      rcon("kill @e[type=item]");
      await sleep(2500); // the clients receive the new place and the blocks
    },
    after: async () => {
      await sleep(800);
      for (const n of names) log.event({ type: "world", diffusion: "test", agent: n, pad: pads.get(n)!.read(bodies.find((x) => x.name === n)!.bot) });
    },
  };
  return [mingle, test];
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
  // People in the run (the scenario's humans) are placed with the agents, and carry the tag too.
  const tagging = [`tag @a remove ${AGENT_TAG}`, ...[...scenario.agents.map((a) => a.name), ...scenario.humans].map((n) => `tag ${n} add ${AGENT_TAG}`)];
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
  let center: { x: number; z: number } | undefined;
  try {
    for (const a of scenario.agents) {
      bodies.push(await MinecraftBody.connect({ username: a.name, host: "127.0.0.1", port: here().port, version, t0 }));
      await new Promise((r) => setTimeout(r, 500));
    }
    center = await place(scenario, log);
  } finally {
    for (const b of bodies) b.quit();
  }
  await new Promise((r) => setTimeout(r, 2000)); // the server writes each player's state as they leave
  return snapshot(name, { scenario: scenario.id, center });
}

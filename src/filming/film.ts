/**
 * Films a stretch of a logged run in Minecraft (docs/videos.md, "Footage"): its campus is raised on the research
 * server, a body per agent acts out what the log says each did, at the pace it happened, and a camera follows.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import pathfinderPkg from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { env, simHome } from "../env.js";
import type { RunEvent } from "../sim/log.js";
import { onStop } from "../sim/on-stop.js";
import { Scenario } from "../sim/scenario.js";
import { type PlacedBuilding, namedRoomsOf, placeAll, planBoxes, planZones } from "../world/buildings.js";
import { groundsBoxes, placeGrounds } from "../world/grounds.js";
import { EYE, MinecraftBody } from "../world/minecraft/body.js";
import { forServer, putBack, raiseBoxes } from "../world/minecraft/buildings.js";
import { groundY } from "../world/minecraft/grove.js";
import { outfitCommands } from "../world/minecraft/outfit.js";
import { routesFor } from "../world/minecraft/routes.js";
import { rcon } from "../world/minecraft/server.js";
import { type Subject, aim, behind, centre, inPicture, sees, shows, stand } from "./camera.js";
import { type Cue, type Spot, pages, take } from "./cues.js";
import { type Part, type Span, cut } from "./edit.js";
import { CAMERA, Screen } from "./screen.js";

const { goals } = pathfinderPkg;
const VERSION = "1.21.1", LEAD_MS = 2500, HOLD_MS = 4000, WALK_MS = 60_000, TURN_MS = 8000, BLINK_MS = 700, CLOSE = 6, APART = 7;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Shoot { run: string; from: number; to: number; who: string[]; out: string; keepSet?: boolean }

const setFile = () => join(simHome(), "film", "set.json");
/** `whole` once every block is up: a build that was killed is put back, not filmed in. */
interface Standing { key: string; floorY: number; undo: string[]; whole?: boolean }

/** Takes the set down: puts back every block it changed. */
export function strike(): boolean {
  if (!existsSync(setFile())) return false;
  putBack((JSON.parse(readFileSync(setFile(), "utf8")) as Standing).undo, rcon);
  rmSync(setFile());
  return true;
}

const place = (s: Scenario, floorY: number): PlacedBuilding[] => placeAll(s.buildings, planZones(s.zones, { x: 0, z: 0 }), () => floorY)
  .map((p) => (p.kind === "schematic" ? { ...p, schematic: forServer(p.schematic, VERSION).schematic } : p));

/** The run's buildings and grounds where the log has them, on this world's ground; the same set left standing is used again. */
async function raise(scenario: Scenario, eye: MinecraftBody): Promise<{ floorY: number; buildings: PlacedBuilding[] }> {
  const key = JSON.stringify([scenario.zones, scenario.buildings, scenario.grounds]);
  if (existsSync(setFile())) {
    const standing = JSON.parse(readFileSync(setFile(), "utf8")) as Standing;
    if (standing.key === key && standing.whole) return { floorY: standing.floorY, buildings: place(scenario, standing.floorY) };
    strike();
  }
  rcon(`tp ${eye.name} 0 120 0`);
  await eye.bot.waitForChunksToLoad();
  await sleep(1500);
  const floorY = groundY(eye.bot, 0, 0), buildings = place(scenario, floorY);
  const grounds = placeGrounds(scenario.grounds, { x: 0, z: 0 }, (x, z) => groundY(eye.bot, x, z), buildings);
  const save = (undo: string[], whole: boolean) => writeFileSync(setFile(), JSON.stringify({ key, floorY, undo, whole } satisfies Standing));
  const { undo } = await raiseBoxes([...buildings.flatMap(planBoxes), ...groundsBoxes(grounds)], eye.bot, rcon, (planned) => save(planned, false));
  save(undo, true);
  return { floorY, buildings };
}

/** Text in a command's entity data. */
const nbt = (text: string, italic: boolean) => `'${JSON.stringify({ text, color: "black", italic }).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/** One agent's body on the set. */
class Actor {
  talking = false;
  walking = false;
  lookAt?: string;
  /** Where this body has been, eye height, its last few seconds. */
  trail: Spot[] = [];
  constructor(readonly body: MinecraftBody) {}
  get name() { return this.body.name; }
  get at() { return this.body.bot.entity.position; }
  get subject(): Subject { const p = this.at; return { name: this.name, eye: { x: p.x, y: p.y + EYE, z: p.z }, yaw: 180 - (this.body.bot.entity.yaw * 180) / Math.PI }; }

  /** Says it in a bubble over the head, a page at a time; `shown` hears of each page as it goes up. */
  async speak(cue: Extract<Cue, { kind: "speak" }>, far: () => number, shown: (page: string) => void): Promise<void> {
    const tag = `bubble_${this.name}`, said = pages(cue.text), each = Math.max(1800, (cue.until - cue.from) / said.length);
    this.talking = true;
    this.lookAt = cue.to;
    const swing = setInterval(() => this.body.bot.swingArm("right"), 1500);
    try {
      for (const page of said) {
        rcon(`kill @e[tag=${tag}]`);
        shown(page);
        const { x, y, z } = this.at, size = `${Math.min(1.4, Math.max(0.4, far() / 10)).toFixed(2)}f`;
        rcon(`summon text_display ${x} ${y + 2.55} ${z} {Tags:["film","${tag}"],billboard:"center",see_through:1b,teleport_duration:3,line_width:190,background:${cue.to ? -1052689 : -1},text:${nbt(page, !!cue.to)},transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],translation:[0f,0f,0f],scale:[${size},${size},${size}]}}`);
        for (const t0 = Date.now(); Date.now() - t0 < each; await sleep(120)) { const p = this.at; rcon(`tp @e[tag=${tag},limit=1] ${p.x.toFixed(2)} ${(p.y + 2.55).toFixed(2)} ${p.z.toFixed(2)}`); }
      }
    } finally { clearInterval(swing); rcon(`kill @e[tag=${tag}]`); this.talking = false; }
  }

  /** Walks there; whether it got there. As near as it gets is there: a spot beside someone may be on a bench. */
  private async go(spot: Spot): Promise<boolean> {
    let done = false;
    const near = () => Math.hypot(this.at.x - spot.x - 0.5, this.at.z - spot.z - 0.5) < CLOSE && Math.abs(this.at.y - spot.y) < 2;
    const walking = this.body.execute({ action: "go_to", ...spot }, WALK_MS).then((r) => { done = true; return r.ok; });
    for (let still = 0, p = this.at.clone(); !done; await sleep(200)) {
      still = p.distanceTo(this.at) < 0.1 ? still + 200 : 0;
      p = this.at.clone();
      if (still >= 1200 && near()) this.body.halt();
    }
    return (await walking) || near();
  }

  /** `via`: the entry of the room the spot is in, which the building's worked-out routes lead to at once; a search across its floors takes 20 s or more. */
  async walk(spot: Spot, via: Spot | undefined, own: () => Spot): Promise<void> {
    this.walking = true;
    try {
      this.body.halt();
      if (via && Math.hypot(this.at.x - via.x, (this.at.y - via.y) * 4, this.at.z - via.z) > 10) await this.go(via);
      // The whole way on foot, long as it is: a body that is moved instead vanishes before the viewer's eyes.
      if (!(await this.go(spot)) && !(await this.go(spot))) { this.body.halt(); rcon(`tp ${this.name} ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5}`); this.trail = []; await sleep(400); }
      // Several stand where one stood in the log: each a step aside from the rest.
      const s = own();
      this.body.bot.pathfinder.setGoal(new goals.GoalBlock(s.x, s.y, s.z));
      await sleep(700);
    } finally { this.walking = false; }
  }

  hold(item?: string): void { rcon(`item replace entity ${this.name} weapon.mainhand with minecraft:${item ?? "air"}`); }

  async give(cue: Extract<Cue, { kind: "give" }>, to: Actor | undefined): Promise<void> {
    this.lookAt = cue.to;
    this.hold(cue.item);
    await sleep(Math.max(600, Math.min(2500, cue.until - cue.from - 400)));
    if (!to) return this.hold();
    const a = this.at, b = to.at, d = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z)), v = Math.min(0.3, 0.06 * d);
    this.body.bot.swingArm("right");
    this.hold();
    rcon(`summon item ${a.x} ${a.y + 1.3} ${a.z} {Tags:["film"],Item:{id:"minecraft:${cue.item}",count:${cue.count}},PickupDelay:12,Motion:[${((b.x - a.x) / d) * v},0.2,${((b.z - a.z) / d) * v}]}`);
  }

  async work(cue: Extract<Cue, { kind: "work" }>): Promise<void> {
    for (const t0 = Date.now(); Date.now() - t0 < cue.until - cue.from; await sleep(300)) this.body.bot.swingArm("right");
    if (cue.item) this.hold(cue.item);
  }
}

/** Free cells to stand on around a spot, nearest first, in plain view of it. */
function room(actor: Actor, spot: Spot): Spot[] {
  const b = actor.body.bot, solid = (x: number, y: number, z: number) => { const k = b.blockAt(new Vec3(x, y, z)); return !k || (k.boundingBox !== "empty" && !k.name.endsWith("carpet")); };
  const out: { c: Spot; d: number }[] = [], c0 = { x: Math.floor(spot.x), y: Math.floor(spot.y), z: Math.floor(spot.z) };
  for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
    const c = { x: c0.x + dx, y: c0.y, z: c0.z + dz };
    if (b.blockAt(new Vec3(c.x, c.y, c.z))?.name === "water" || solid(c.x, c.y, c.z) || solid(c.x, c.y + 1, c.z) || !solid(c.x, c.y - 1, c.z)) continue;
    const eye = (p: Spot) => ({ x: p.x + 0.5, y: p.y + EYE, z: p.z + 0.5 });
    if (sees({ solid }, eye(c0), eye(c))) out.push({ c, d: Math.hypot(dx, dz) });
  }
  // Not shoulder to shoulder: every other cell first.
  const loose = (c: Spot) => ((c.x + c.z) % 2 === 0 ? 0 : 2);
  return out.sort((a, b2) => a.d + loose(a.c) - b2.d - loose(b2.c)).map((o) => o.c);
}

/** Each in a colour of their own, as the server gives several the same default skin; a role's outfit goes over it. */
const SHIRTS = [0xd9622b, 0x2f6fbf, 0xe3b92c, 0x4f9a3a, 0x9a4bb8, 0xd64f7f, 0x2aa198, 0xf2f2ee, 0x6b4a2f];
/** How far behind a walker the camera follows, the first that sees them: nearer round a corner. */
const FOLLOW = [4, 3, 2.2, 1.6];
const TAGGED = "@e[tag=film_camera,limit=1]";

/** Words as they went up over someone's head, in ms of the footage. */
export interface Line { from: number; until: number; agent: string; to?: string; text: string }

export async function film(o: Shoot): Promise<{ missed: string[]; lines: Line[]; parts: Part[] }> {
  const home = simHome(), dir = join(home, "runs", o.run);
  const scenario = Scenario.parse((JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { scenario: unknown }).scenario);
  const events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const script = take(events, o.from, o.to), loggedFloor = (events.find((e) => e.buildings instanceof Array)?.buildings as { floorY: number }[] | undefined)?.[0].floorY ?? 64;
  const unknown = o.who.filter((n) => !script.start[n]);
  if (unknown.length) throw new Error(`not in the run then: ${unknown.join(", ")}`);
  mkdirSync(join(home, "film"), { recursive: true });
  const port = Number(env("MINECRAFT_PORT", "25565")), actors = new Map<string, Actor>(), missed: string[] = [];
  let screen: Screen | undefined;
  const day = /(true|false)/.exec(rcon("gamerule doDaylightCycle"))?.[1] ?? "true";
  // A signal skips the finally: the game client and its hidden screen would run on, and the set stand.
  const stopHandled = onStop(() => {
    screen?.kill();
    for (const c of ["kill @e[tag=film]", `gamerule doDaylightCycle ${day}`]) try { rcon(c); } catch { /* the server is gone */ }
    if (!o.keepSet) try { strike(); } catch (e) { console.error(`the set still stands: ${(e as Error).message}; pnpm film strike`); }
  });
  try {
    for (const name of Object.keys(script.start)) actors.set(name, new Actor(await MinecraftBody.connect({ username: name, host: "127.0.0.1", port, version: VERSION, t0: Date.now() })));
    const cast = [...actors.values()];
    for (const a of cast) for (const c of [`gamemode survival ${a.name}`, `clear ${a.name}`, `effect give ${a.name} minecraft:resistance infinite 4 true`]) rcon(c);
    for (const c of ["gamerule doDaylightCycle false", "time set 3000", "weather clear 1d"]) rcon(c);
    const { floorY, buildings } = await raise(scenario, cast[0].body), routes = routesFor(buildings, VERSION);
    cast.forEach((a, i) => { for (const c of outfitCommands(a.name, { chest: SHIRTS[i % SHIRTS.length] })) rcon(c); });
    const outfits = scenario.institution?.outfits ?? {};
    for (const [name, role] of Object.entries(scenario.institution?.roles.assigned ?? {})) if (actors.has(name) && outfits[role]) for (const c of outfitCommands(name, outfits[role])) rcon(c);
    const onSet = (p: Spot): Spot => ({ x: Math.floor(p.x), y: Math.floor(p.y) + floorY - loggedFloor, z: Math.floor(p.z) });

    const rooms = [...namedRoomsOf(buildings).values()].map((r) => r.room);
    const entry = (p: Spot) => rooms.find((r) => r.boxes.some(([x1, y1, z1, x2, y2, z2]) => p.x >= x1 && p.x <= x2 && p.y >= y1 - 1 && p.y <= y2 && p.z >= z1 && p.z <= z2))?.entry;
    const taken = new Map<string, Spot>();
    const own = (a: Actor, spot: Spot) => {
      taken.delete(a.name);
      const free = room(a, spot).find((c) => ![...taken.values()].some((t) => t.x === c.x && t.y === c.y && t.z === c.z)) ?? spot;
      taken.set(a.name, free);
      return free;
    };
    for (const a of cast) { a.body.routes = routes; const s = onSet(script.start[a.name]); rcon(`tp ${a.name} ${s.x + 0.5} ${s.y} ${s.z + 0.5}`); }
    await sleep(3000);
    for (const a of cast) { const s = own(a, onSet(script.start[a.name])); rcon(`tp ${a.name} ${s.x + 0.5} ${s.y} ${s.z + 0.5}`); }

    screen = await Screen.open(home, port, () => rcon("list").includes(CAMERA), (s) => { screen = s; });
    const lead = cast.find((a) => a.name === o.who[0])!, p0 = lead.at;
    rcon(`kill @e[tag=film]`);
    for (const c of [`gamemode spectator ${CAMERA}`, `effect give ${CAMERA} minecraft:night_vision infinite 0 true`, `tp ${CAMERA} ${p0.x} ${p0.y + 1} ${p0.z}`, `summon item_display ${p0.x} ${p0.y + 1} ${p0.z} {Tags:["film","film_camera"],teleport_duration:6}`]) rcon(c);
    await sleep(12_000); // the client's own notices leave the screen
    rcon(`spectate ${TAGGED} ${CAMERA}`);

    // The camera: on who acts now among those the film is about, still while it sees them, a cut when it does not.
    let rolling = true, now = o.from - LEAD_MS, spot: Spot | undefined, look: Spot | undefined, since = 0, lost = 0, on = "", onSince = Date.now();
    const near = (a: Actor) => { const e = a.body.bot; return { solid: (x: number, y: number, z: number) => (e.blockAt(new Vec3(x, y, z)) ?? { boundingBox: "empty" }).boundingBox !== "empty" }; };
    const due = new Map<Cue, number>();
    let people = [lead], t0 = 0;
    const walks: Span[] = [], blinks: Span[] = [], empties: Span[] = [];
    let blind: number | undefined;
    const focus = (): Actor[] => {
      const all = [...due.keys()].filter((c) => (c.kind === "walk") === actors.get(c.agent)!.walking);
      // Not one person for long while others are at something too.
      const others = Date.now() - onSince > TURN_MS ? all.filter((c) => c.agent !== people[0].name) : [], live = others.length ? others : all;
      const cue = live.findLast((c) => c.kind === "speak") ?? live.findLast((c) => c.kind === "give") ?? live.at(-1), a = cue && actors.get(cue.agent);
      if (!a) return people;
      const to = "to" in cue && cue.to ? actors.get(cue.to) : undefined;
      return to && to.at.distanceTo(a.at) < 12 ? [a, to] : [a];
    };
    const shoot = () => {
      const t = Date.now(), want = focus(), key = want.map((a) => a.name).join();
      if (key !== on && t - since > HOLD_MS) { people = want; on = key; spot = undefined; onSince = t; }
      // Two who part are not one picture: the point between them is a wall.
      if (people.length > 1 && (people[0].at.distanceTo(people[1].at) > APART || !sees(near(people[0]), people[0].subject.eye, people[1].subject.eye))) {
        people = [people.find((a) => a.walking) ?? people[0]]; on = people[0].name; spot = undefined; onSince = t;
      }
      const w = near(people[0]), subjects = people.map((a) => a.subject);
      const rest = cast.filter((a) => !people.includes(a)).map((a) => a.subject);
      const seen = spot && subjects.every((s) => shows(w, spot!, s, rest) >= 0.5) && Math.hypot(...(["x", "y", "z"] as const).map((k) => spot![k] - centre(subjects)[k])) < 11;
      if (seen) lost = t;
      const was = spot;
      let moved = false;
      // Someone on the move is followed along the way they came, which is clear by nature.
      const walker = people.length === 1 && people[0].walking ? people[0] : undefined, eyes = walker?.subject.eye,
        back = walker && FOLLOW.map((d) => behind(walker.trail, d)).find((p) => p && sees(w, { ...p, y: p.y + 0.5 }, eyes!));
      if (back) {
        moved = !spot || Math.hypot(back.x - spot.x, back.y - spot.y, back.z - spot.z) > 3;
        spot = { x: back.x, y: back.y + 0.5, z: back.z };
        if (moved) { since = t; look = undefined; }
        lost = t;
      } else
      if (!spot || (!seen && t - lost > 500)) {
        const next = stand(w, subjects, rest);
        if (next) { spot = next; since = lost = t; moved = true; look = undefined; }
      }
      const empty = !spot || !look || !cast.some((a) => o.who.includes(a.name) && inPicture(near(a), spot!, look!, a.subject, cast.filter((b) => b !== a).map((b) => b.subject)));
      if (t0 && empty) blind ??= t - t0; else if (blind !== undefined) { empties.push({ from: blind, until: t - t0 }); blind = undefined; }
      if (!spot) return;
      const c = centre(subjects), k = look ? 0.35 : 1;
      look = { x: (look?.x ?? 0) * (1 - k) + c.x * k, y: (look?.y ?? 0) * (1 - k) + (c.y + 0.25) * k, z: (look?.z ?? 0) * (1 - k) + c.z * k };
      const { yaw, pitch } = aim(spot, look), tp = `tp ${TAGGED} ${spot.x.toFixed(3)} ${spot.y.toFixed(3)} ${spot.z.toFixed(3)} ${yaw.toFixed(2)} ${pitch.toFixed(2)}`;
      if (moved && t0 && (!was || Math.hypot(was.x - spot.x, was.y - spot.y, was.z - spot.z) > 12)) blinks.push({ from: t - t0, until: t - t0 + BLINK_MS });
      if (moved) { rcon(`data merge entity ${TAGGED} {teleport_duration:0}`); rcon(tp); setTimeout(() => rcon(`data merge entity ${TAGGED} {teleport_duration:6}`), 100); } else rcon(tp);
    };
    shoot();
    await sleep(2500);

    t0 = Date.now();
    const stop = screen.record(o.out), doing: Promise<unknown>[] = [], queue = new Map<string, Promise<unknown>>();
    const lines: Line[] = [];
    // The text twin walks in straight lines and a body takes the stairs: the log's clock stops while anyone the film is
    // about is still at something the log has finished, so everything keeps its order.
    let k = 0, shot = 0, last = Date.now(), dull: number | undefined;
    const stood = new Map<string, Vec3>();
    while (now < o.to || due.size) {
      const t = Date.now(), late = [...due].filter(([c]) => c.until <= now);
      if (!late.length) now += t - last;
      const gap = t - last;
      last = t;
      const stuck = late.find(([, began]) => t - began > 2 * WALK_MS + 30_000);
      if (stuck) { due.delete(stuck[0]); missed.push(`${stuck[0].agent}, ${stuck[0].kind} at ${stuck[0].from}: never ended`); }
      screen.check();
      for (; k < script.cues.length && script.cues[k].from <= Math.min(now, o.to); k++) {
        const c = script.cues[k], a = actors.get(c.agent)!;
        // One thing at a time each, as in the log: a slow walk delays what follows it.
        const next = (queue.get(a.name) ?? Promise.resolve()).then(async () => {
          if (c.kind === "walk") {
            // Up to a person: the text twin stops on the straight line to them, which may be inside a wall or an aquarium.
            const by = c.near ? actors.get(c.near) : undefined, s = by ? { x: Math.floor(by.at.x), y: Math.floor(by.at.y), z: Math.floor(by.at.z) } : onSet(c.spot);
            await a.walk(s, entry(s), () => own(a, s));
            if (rolling && (Math.hypot(a.at.x - s.x - 0.5, a.at.z - s.z - 0.5) > CLOSE || Math.abs(a.at.y - s.y) > 2)) missed.push(`${a.name} did not reach where the log has them at ${c.until}`);
          } else if (c.kind === "speak") { 
            // Only those the film is about are heard: nine talking at once is a wall of bubbles.
            if (o.who.includes(a.name)) {
              await a.speak(c, () => (spot ? Math.hypot(spot.x - a.at.x, spot.y - a.at.y, spot.z - a.at.z) : 6), (text) => {
                const at = Date.now() - t0, open = lines.findLast((l) => l.agent === a.name);
                if (open && open.until > at) open.until = at;
                lines.push({ from: at, until: at + Math.max(1800, (c.until - c.from) / pages(c.text).length), agent: a.name, text, ...(c.to ? { to: c.to } : {}) });
              });
            } else await sleep(c.until - c.from);
          } else if (c.kind === "give") await a.give(c, actors.get(c.to)); else await a.work(c);
        }).catch((e: Error) => { missed.push(`${a.name}, ${c.kind} at ${c.from}: ${e.message}`); });
        queue.set(a.name, next); if (o.who.includes(a.name)) { due.set(c, Date.now()); void next.then(() => due.delete(c)); } doing.push(next);
      }
      const onlyWalking = late.length > 0 && [...due.keys()].every((c) => c.kind === "walk" && actors.get(c.agent)!.walking) && !cast.some((a) => a.talking);
      if (onlyWalking) dull ??= t - t0; else if (dull !== undefined) { walks.push({ from: dull, until: t - t0 }); dull = undefined; }
      for (const a of cast) {
        const p = a.at.clone(), before = stood.get(a.name), far = before ? p.distanceTo(before) : 0;
        // Faster than anyone runs, however long this turn of the loop took.
        if (far > 1.5 + gap * 0.012) missed.push(`${a.name} jumped ${Math.round(far)} blocks ${Math.round((t - t0) / 1000)} s into the footage, from ${before!.floored()} to ${p.floored()}`);
        stood.set(a.name, p);
      }
      const voices = cast.filter((a) => a.talking);
      for (const a of cast) {
        const { eye } = a.subject, last = a.trail.at(-1);
        if (!last || Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z) > 0.15) a.trail = [...a.trail.slice(-60), eye];
        if (a.walking) continue;
        const at = (a.lookAt && actors.get(a.lookAt)) || voices.filter((v) => v !== a && v.at.distanceTo(a.at) < 10).at(-1) || cast.filter((b) => b !== a).sort((x, y) => x.at.distanceTo(a.at) - y.at.distanceTo(a.at))[0];
        if (at && at.at.distanceTo(a.at) < 12) void a.body.bot.lookAt(at.at.offset(0, EYE, 0)).catch(() => {});
      }
      if (t - shot > 200) { shoot(); shot = t; }
      await sleep(50);
    }
    rolling = false;
    const length = Date.now() - t0;
    if (dull !== undefined) walks.push({ from: dull, until: length });
    if (blind !== undefined) empties.push({ from: blind, until: length });
    // A moment without any of them in the picture is not shown, unless someone is heard in it: then it is told.
    for (const e of empties.filter((x) => x.until - x.from > 600)) {
      if (lines.some((l) => l.from < e.until && l.until > e.from)) missed.push(`nobody in the picture from ${Math.round(e.from / 1000)} to ${Math.round(e.until / 1000)} s of the footage, while someone speaks`);
      else blinks.push(e);
    }
    await stop();
    await Promise.race([Promise.all(doing), sleep(3000)]);
    return { missed, lines, parts: cut(length, walks, blinks) };
  } finally {
    stopHandled();
    for (const c of ["kill @e[tag=film]", `gamerule doDaylightCycle ${day}`]) try { rcon(c); } catch { /* the server is gone */ }
    await screen?.close();
    for (const a of actors.values()) { try { a.hold(); rcon(`clear ${a.name}`); rcon(`effect clear ${a.name}`); } catch { /* gone */ } a.body.quit(); }
    if (!o.keepSet) try { strike(); } catch (e) { console.error(`the set still stands: ${(e as Error).message}; pnpm film strike`); }
  }
}

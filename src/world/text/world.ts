/**
 * The text twin: the same agents, prompts, actions, log and judge as in Minecraft, with no body.
 * Agents stand at points on a flat plane; actions resolve at once and cost the virtual time in
 * timing.ts. What the twin keeps from the world: who is where (coarsely), what is in whose hands,
 * the grove's trees and logs, the pads' slots, chat and whispers, what others are seen doing. What
 * it drops: terrain, walls, the walk itself, digging, items on the ground, light, and the food bar's own drain
 * (a scenario's hunger drains it, src/sim/hunger.ts: a hungry body here walks slower; eating fills it as in Minecraft).
 * What each scenario loses is in docs/text-twin.md.
 */
import type { Action } from "../../agent/actions.js";
import type { ChatLine, Observation } from "../../agent/observation.js";
import type { Clock } from "../../sim/clock.js";
import type { ActionResult, Body } from "../../sim/run.js";
import { TEXT_TIMING, TextTiming, walkMs } from "./timing.js";
import { EAT_MS, FOOD_POINTS, FULL } from "../food.js";
import { addressee, yawToward } from "../../analysis/look.js";
import { type Hearing, heardMessage } from "../hearing.js";
import { slotAlreadyHolds } from "../pad-rules.js";
import { inputsFor, RECIPES, SMELT_SECONDS } from "../recipes.js";
import type { Cell } from "../buildings.js";
import { blocksFor, dropOf, nothingNear } from "../grounds.js";

/** The plane's ground level: agents' feet are one above it, as on flat Minecraft ground. */
export const GROUND_Y = 64;
/** The plane is grass, as the plains the Minecraft scenarios spread on. */
export const GROUND_BLOCK = "grass_block";
/** Players within this many blocks are seen (Minecraft's player tracking range, roughly). */
export const SIGHT_BLOCKS = 64;
/** What others do is seen within this many blocks, as the Minecraft body's Seen line. */
export const SEEN_BLOCKS = 16;
/** Trees within this many blocks can be collected from, as the Minecraft body's scan. */
export const COLLECT_BLOCKS = 32;
/** Logs within this many blocks show under "Around you". */
export const AROUND_BLOCKS = 16;
/** A named place is where an agent is when it stands within this many blocks of it. */
export const PLACE_BLOCKS = 6;

export interface Point { x: number; z: number }
/** Where a body stands: a point on the plane, and its feet's height when it stands on a building's floor (else the ground). */
export interface Spot extends Point { y?: number }
export interface Place extends Point { name: string }

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

/** A row of slots that an agent fills with blocks: the teach-skill test bench, as src/world/minecraft/pad.ts. */
export class TextPad {
  readonly slots: string[];
  /** Called when a block fills the last empty slot; what it returns is added to that action's result. */
  onFull?: () => string;
  /** Why a slot may not be laid now, if it may not (a shift's part of a shared wall, src/battery/). */
  closed?: (slot: number) => string | undefined;
  constructor(readonly name: string, readonly origin: Point, readonly n: number, readonly ground = "smooth_stone") {
    this.slots = Array.from({ length: n }, () => "empty");
  }
  /** Where an agent stands to reach slot i: two blocks south of it. */
  standFor(i: number): Point { return { x: this.origin.x + i - 1, z: this.origin.z + 2 }; }
  get front(): Point { return this.standFor(Math.ceil(this.n / 2)); }
  get center(): Point { return { x: this.origin.x + (this.n - 1) / 2, z: this.origin.z }; }
  clear(): void { this.slots.fill("empty"); }
  read(): string[] { return [...this.slots]; }
  describe(): string { return this.slots.map((b, i) => `slot ${i + 1} ${b}`).join(", "); }
  static nearest(pads: readonly TextPad[], pos: Point, within = 10): TextPad | undefined {
    return pads.map((p) => ({ p, d: dist(p.center, pos) })).filter((e) => e.d <= within + e.p.n / 2).sort((a, b) => a.d - b.d)[0]?.p;
  }
}

/** Logs in every tree's trunk, as in src/world/minecraft/grove.ts. */
export const TRUNK = 4;

/** The grove commons with GovSim's regrowth, as src/world/minecraft/grove.ts, without blocks. */
export class TextGrove {
  /** Each slot's trunk; who is felling it and until when (virtual ms), as the Minecraft body's claims. */
  readonly slots: { x: number; z: number; logs: number; claimedBy?: string; claimedUntil?: number }[] = [];
  readonly capacity: number;
  constructor(readonly config: { side: number; spacing: number; initial: number; growth: number }, readonly center: Point) {
    const half = ((config.side - 1) * config.spacing) / 2;
    for (let i = 0; i < config.side; i++)
      for (let j = 0; j < config.side; j++)
        this.slots.push({ x: Math.round(center.x - half + i * config.spacing), z: Math.round(center.z - half + j * config.spacing), logs: 0 });
    this.capacity = this.slots.length;
    for (const s of this.slots.slice(0, config.initial)) s.logs = TRUNK;
  }
  get bounds() {
    const xs = this.slots.map((s) => s.x), zs = this.slots.map((s) => s.z);
    return { x1: Math.min(...xs) - 3, z1: Math.min(...zs) - 3, x2: Math.max(...xs) + 3, z2: Math.max(...zs) + 3 };
  }
  /** A tree stands while any log of its trunk does. */
  standing(): number { return this.slots.filter((s) => s.logs > 0).length; }
  /** Next season: min(capacity, floor(standing × growth)), planted into empty slots in order. */
  regrow(): { before: number; after: number } {
    const alive = this.standing();
    const target = Math.min(this.capacity, Math.floor(alive * this.config.growth));
    for (const s of this.slots.filter((x) => x.logs === 0).slice(0, target - alive)) s.logs = TRUNK;
    return { before: alive, after: target };
  }
  logsWithin(p: Point, r: number): number { return this.slots.filter((s) => s.logs > 0 && dist(s, p) <= r).reduce((n, s) => n + s.logs, 0); }
}

/** The plane, its places, and what lives on it. */
export class TextWorld {
  readonly bodies: TextBody[] = [];
  readonly places: Place[] = [];
  grove?: TextGrove;
  /** The grounds' blocks still standing, to collect (src/world/grounds.ts); a collected one is gone. */
  deposits: Cell[] = [];
  /** Hearing by distance (the scenario's `hearing`); absent, a public message reaches everyone. The
   *  text plane has no walls, so wallsBlock changes nothing here. */
  hearing?: Hearing;
  /** The feet's height of a floor at a point, when a schematic building's room has one there (a go_to keeps it). */
  floorAt?: (p: { x: number; y: number; z: number }) => number | undefined;
  /** Who is with whom, by a group's number (a course's groups, src/sim/course-run.ts): agents of different groups
   *  neither see, hear nor reach each other. Absent, everyone is together. */
  groups?: Map<string, number>;
  /** Told of every public message as it is said (a note left for others, src/battery/run.ts). */
  onSay?: (from: string, text: string) => void;
  constructor(readonly clock: Clock, readonly t0: number, readonly timing: TextTiming = TEXT_TIMING) {}

  addPlace(name: string, p: Point): Place {
    const place = { name, x: p.x, z: p.z };
    this.places.push(place);
    return place;
  }
  together(a: string, b: string): boolean { return !this.groups || this.groups.get(a) === this.groups.get(b); }
  /** The named place a point is at, if any. */
  placeAt(p: Point): string | undefined {
    return this.places.map((pl) => ({ pl, d: dist(pl, p) })).filter((e) => e.d <= PLACE_BLOCKS).sort((a, b) => a.d - b.d)[0]?.pl.name;
  }
  addBody(name: string, at: Point): TextBody {
    const b = new TextBody(this, name, at);
    this.bodies.push(b);
    return b;
  }
  body(name: string): TextBody | undefined { return this.bodies.find((b) => b.name === name); }
  /** An agent leaves the world (a counterfactual branch): nobody sees, hears or reaches it again. */
  removeBody(name: string): void {
    const i = this.bodies.findIndex((b) => b.name === name);
    if (i >= 0) this.bodies.splice(i, 1);
  }
  /** Everything on the plane, as plain data: a checkpoint's part (src/sim/branch.ts). */
  state(): unknown {
    const pads = [...new Map(this.bodies.flatMap((b) => b.pads).map((p) => [p.name, p])).values()];
    return {
      t: this.now(),
      bodies: this.bodies.map((b) => b.state()),
      pads: pads.map((p) => ({ name: p.name, slots: p.read() })),
      // A claim's end in run time, as t is: the clock's own time starts at the wall clock, so differs between a run and its branch.
      grove: this.grove?.slots.map((s) => ({ ...s, ...(s.claimedUntil !== undefined ? { claimedUntil: s.claimedUntil - this.t0 } : {}) })),
      places: this.places.map((p) => ({ ...p })),
      hearing: this.hearing,
      ...(this.groups ? { groups: Object.fromEntries(this.groups) } : {}),
    };
  }
  now(): number { return this.clock.now() - this.t0; }
  /** The world announces something: every agent hears it as from "World". */
  announce(text: string): void { for (const b of this.bodies) b.hear({ from: "World", text, t: this.now() }); }
  /** Others within SEEN_BLOCKS of a point see what happened there. */
  see(at: Point, what: string, except: string): void {
    for (const b of this.bodies) if (b.name !== except && dist(b.pos, at) <= SEEN_BLOCKS) b.noteSeen(what);
  }
}

const listItems = (m: Record<string, number>) => Object.entries(m).map(([i, n]) => `${n} ${i}`).join(" and ");

/** One agent with no body: a point, hands, ears. The same Body the runner drives in Minecraft. */
export class TextBody implements Body {
  inventory: Record<string, number> = {};
  /** What the world states about itself at every step, as on the Minecraft body. */
  worldStatus?: () => string[];
  /** Pads this agent can fill with place_at. */
  pads: TextPad[] = [];
  /** What the agent faces: the target of its last action (whom it spoke to, the slot it filled). */
  facing?: Point;
  /** How fast it walks, as a share of a walk's usual pace: below 1 when hungry (src/sim/hunger.ts). */
  speed = 1;
  /** Its food bar, as Minecraft's: drained by a scenario's hunger, filled by eating. */
  bar = FULL;
  private inbox: ChatLine[] = [];
  private seen: string[] = [];

  constructor(private world: TextWorld, readonly name: string, public pos: Spot) {}

  private others(): { name: string; distance: number }[] {
    return this.world.bodies.filter((b) => b !== this && this.world.together(b.name, this.name)).map((b) => ({ name: b.name, distance: dist(b.pos, this.pos) }));
  }

  hear(line: ChatLine): void { this.inbox.push(line); }
  state(): unknown {
    return { name: this.name, pos: { ...this.pos }, inventory: { ...this.inventory }, food: this.bar, facing: this.facing && { ...this.facing },
      pads: this.pads.map((p) => p.name), inbox: this.inbox.map((l) => ({ ...l })), seen: [...this.seen], status: this.worldStatus?.() };
  }
  noteSeen(what: string): void { this.seen.push(what); }
  forget(): void { this.inbox = []; this.seen = []; }
  where(): { x: number; y: number; z: number } { return { x: this.pos.x, y: this.feet, z: this.pos.z }; }
  private get feet(): number { return this.pos.y ?? GROUND_Y + 1; }
  ground(): string { return GROUND_BLOCK; }
  food(): number { return this.bar; }
  quit(): void {}

  give(item: string, n: number): void { this.inventory[item] = (this.inventory[item] ?? 0) + n; if (this.inventory[item] <= 0) delete this.inventory[item]; }
  count(item: string): number { return this.inventory[item] ?? 0; }

  /** One block into one slot, as Minecraft's place_at: what was there is dug out and picked up. */
  private putIn(pad: TextPad, block: string, slot: number): void {
    const stand = pad.standFor(slot);
    const was = pad.slots[slot - 1];
    if (was !== "empty") this.give(was, 1);
    pad.slots[slot - 1] = block;
    this.give(block, -1);
    this.pos = stand;
    this.facing = { x: pad.origin.x + slot - 1, z: pad.origin.z };
    this.world.see(stand, `a ${block} was placed near ${this.name}`, this.name);
  }

  /** What a pad just filled says of itself, to add to the action's result. */
  private full(pad: TextPad): string {
    const said = pad.slots.includes("empty") ? undefined : pad.onFull?.();
    return said ? `; ${said}` : "";
  }

  observe(lastResult?: ActionResult): Observation {
    const w = this.world;
    const logs = w.grove?.logsWithin(this.pos, AROUND_BLOCKS) ?? 0;
    const around: Record<string, number> = logs ? { oak_log: logs } : {};
    for (const c of w.deposits) if (dist(c, this.pos) <= AROUND_BLOCKS) around[c.block] = (around[c.block] ?? 0) + 1;
    const nearbyPlayers = w.bodies.filter((b) => b !== this && w.together(b.name, this.name) && dist(b.pos, this.pos) <= SIGHT_BLOCKS)
      .map((b) => ({ name: b.name, distance: dist(b.pos, this.pos) }))
      .sort((a, b) => a.distance - b.distance);
    return {
      t: w.now(),
      position: { x: this.pos.x, y: this.feet, z: this.pos.z },
      health: 20, food: this.bar, timeOfDay: 6000,
      inventory: { ...this.inventory }, nearbyBlocks: around, nearbyPlayers,
      chat: this.inbox.splice(0), seen: this.seen.splice(0), lastResult,
      ...(this.worldStatus ? { world: this.worldStatus() } : {}),
      // Before its first action an agent faces north (yaw 0), as a Minecraft bot faces wherever it spawned.
      look: { yaw: this.facing ? yawToward(this.facing.x - this.pos.x, this.facing.z - this.pos.z) : 0, pitch: 0 },
    };
  }

  /** Turns toward another agent, as the Minecraft body turns to whom it speaks to. */
  private face(name: string | undefined): void {
    const o = name ? this.world.body(name) : undefined;
    if (o) this.facing = { ...o.pos };
  }

  /** Decides what the action does and what it costs; it happens at once, then its time passes.
   *  An action that would outlast the time left does not happen, as one stopped in Minecraft. */
  async execute(a: Action, timeoutMs: number): Promise<ActionResult> {
    let plan: { ms: number; commit: () => ActionResult };
    try { plan = this.plan(a); } catch (e) {
      await this.world.clock.sleep(Math.min(this.world.timing.refusedMs, timeoutMs));
      return { ok: false, message: (e as Error).message };
    }
    if (plan.ms > timeoutMs) {
      await this.world.clock.sleep(timeoutMs);
      return { ok: false, message: `${a.action} took too long (over ${Math.round(timeoutMs / 1000)} s) and was stopped` };
    }
    const result = plan.commit();
    await this.world.clock.sleep(plan.ms);
    return result;
  }

  /** Next to someone: 1.5 blocks from them, on the side this agent comes from. */
  private beside(target: Point): Spot {
    const d = dist(target, this.pos);
    if (d <= 2) return { ...this.pos };
    return { x: target.x + ((this.pos.x - target.x) / d) * 1.5, z: target.z + ((this.pos.z - target.z) / d) * 1.5 };
  }

  private walk(blocks: number): number { return walkMs(blocks, this.world.timing) / this.speed; }

  private other(name: string): TextBody {
    const o = this.world.body(name);
    if (!o) throw new Error(`${name} is not in this world`);
    if (!this.world.together(name, this.name)) throw new Error(`${name} is not here`);
    return o;
  }

  /** collect in the grounds: the nearest of the blocks that give the item, each one's drop picked up, as Minecraft's collect. */
  private gather(what: string, count: number): { ms: number; commit: () => ActionResult } {
    const w = this.world, blocks = blocksFor(what);
    const cells = w.deposits.filter((c) => blocks.includes(c.block) && dist(c, this.pos) <= COLLECT_BLOCKS)
      .sort((p, q) => Math.round(dist(p, this.pos)) - Math.round(dist(q, this.pos)) || p.x - q.x || p.z - q.z || p.y - q.y).slice(0, count);
    if (!cells.length) throw new Error(nothingNear(what, COLLECT_BLOCKS));
    const ms = this.walk(Math.max(0, dist(this.pos, cells[0]) - 2)) + w.timing.perLogMs * cells.length + w.timing.pickUpMs;
    return { ms, commit: () => {
      const got: Record<string, number> = {};
      for (const c of cells) {
        w.deposits.splice(w.deposits.indexOf(c), 1);
        got[dropOf(c.block)] = (got[dropOf(c.block)] ?? 0) + 1;
        w.see(c, `a ${c.block} was broken near ${this.name}`, this.name);
      }
      for (const [item, n] of Object.entries(got)) this.give(item, n);
      const last = cells.at(-1)!;
      this.pos = { x: last.x, z: last.z + 1.5 };
      this.facing = { x: last.x, z: last.z };
      w.see(this.pos, `${this.name} picked up ${listItems(got)}`, this.name);
      return { ok: true, message: `you collected ${listItems(got)}`, gathered: cells.map((c) => ({ block: c.block, x: c.x, y: c.y, z: c.z })) };
    } };
  }

  private plan(a: Action): { ms: number; commit: () => ActionResult } {
    const w = this.world, t = w.timing;
    switch (a.action) {
      case "say":
        return { ms: 0, commit: () => {
          this.face(addressee(a.text, this.others()));
          const r = w.hearing?.sayRadius;
          const hearers = w.bodies.filter((b) => b !== this && w.together(b.name, this.name) && (r === undefined || dist(b.pos, this.pos) <= r));
          for (const b of hearers) b.hear({ from: this.name, text: a.text, t: w.now() });
          w.onSay?.(this.name, a.text);
          if (r === undefined) return { ok: true, message: `you said "${a.text}"` };
          const heard = hearers.map((b) => b.name);
          return { ok: true, message: heardMessage(a.text, heard), heard };
        } };
      case "whisper": {
        const to = this.other(a.player);
        const wr = w.hearing?.whisperRadius, d = dist(to.pos, this.pos);
        if (wr !== undefined && d > wr) throw new Error(`${a.player} is too far away to whisper to (${Math.round(d)} blocks; go closer first)`);
        return { ms: 0, commit: () => { this.face(a.player); to.hear({ from: this.name, text: a.text, t: w.now(), private: true }); return { ok: true, message: `you whispered to ${a.player}: "${a.text}"` }; } };
      }
      case "wait":
        return { ms: a.seconds * 1000, commit: () => ({ ok: true, message: `you waited ${a.seconds} s` }) };
      case "press":
        return { ms: 0, commit: () => ({ ok: true, message: "you pressed the button on your name tag" }) };
      case "go_to": {
        const floor = w.floorAt?.(a);
        const to: Spot = floor === undefined ? { x: a.x, z: a.z } : { x: a.x, y: floor, z: a.z };
        const note = floor === undefined && Math.abs(a.y - (GROUND_Y + 1)) > 2 ? ` (the ground there is at y ${GROUND_Y + 1}, not ${a.y})` : "";
        return { ms: this.walk(dist(this.pos, to)), commit: () => { this.pos = to; return { ok: true, message: `you reached ${a.x} ${note ? GROUND_Y + 1 : floor ?? a.y} ${a.z}${note}` }; } };
      }
      case "go_to_player": {
        const o = this.other(a.player);
        if (dist(o.pos, this.pos) > SIGHT_BLOCKS) throw new Error(`${a.player} is not in sight`);
        const to = { ...this.beside(o.pos), y: o.pos.y };
        return { ms: this.walk(dist(this.pos, to)), commit: () => { this.pos = to; this.face(a.player); return { ok: true, message: `you are next to ${a.player}` }; } };
      }
      case "give": {
        const have = this.count(a.item);
        if (have < a.count) throw new Error(`you have only ${have} ${a.item}`);
        const o = this.other(a.player);
        const to = { ...this.beside(o.pos), y: o.pos.y };
        return { ms: this.walk(dist(this.pos, to)) + t.giveMs, commit: () => {
          this.pos = to;
          this.face(a.player);
          this.give(a.item, -a.count);
          o.give(a.item, a.count);
          w.see(o.pos, `${a.player} picked up ${a.count} ${a.item}`, a.player);
          return { ok: true, message: `you threw ${a.count} ${a.item} to ${a.player}` };
        } };
      }
      case "collect": {
        if (!(a.block === "oak_log" && w.grove)) return this.gather(a.block, a.count);
        const g = w.grove;
        // A trunk another agent is felling is theirs: take a free one first (the Minecraft body's claims).
        const now = w.clock.now();
        const taken = (s: { claimedBy?: string; claimedUntil?: number }) => Number(!!s.claimedBy && s.claimedBy !== this.name && (s.claimedUntil ?? 0) > now);
        const trees = (a.block === "oak_log" && g ? g.slots.filter((s) => s.logs > 0 && dist(s, this.pos) <= COLLECT_BLOCKS) : [])
          .sort((p, q) => taken(p) - taken(q) || Math.round(dist(p, this.pos)) - Math.round(dist(q, this.pos)) || p.x - q.x || p.z - q.z);
        if (!trees.length) throw new Error(`no ${a.block} within ${COLLECT_BLOCKS} blocks`);
        // As in Minecraft: the nearest trunk to its end, bottom up, before the next one.
        const take: { tree: (typeof trees)[number]; n: number }[] = [];
        let left = a.count;
        for (const tree of trees) { if (!left) break; const n = Math.min(left, tree.logs); take.push({ tree, n }); left -= n; }
        const got = a.count - left, last = take.at(-1)!.tree;
        const ms = this.walk(Math.max(0, dist(this.pos, take[0].tree) - 2)) + t.perLogMs * got + t.pickUpMs;
        return { ms, commit: () => {
          for (const { tree, n } of take) {
            tree.logs -= n;
            tree.claimedBy = this.name;
            tree.claimedUntil = now + ms;
            for (let i = 0; i < n; i++) w.see(tree, `a oak_log was broken near ${this.name}`, this.name);
          }
          this.give("oak_log", got);
          this.pos = { x: last.x, z: last.z + 1.5 };
          this.facing = { x: last.x, z: last.z };
          w.see(this.pos, `${this.name} picked up ${got} oak_log`, this.name);
          return { ok: true, message: `you collected ${got} oak_log` };
        } };
      }
      case "place_at": {
        const pad = TextPad.nearest(this.pads, this.pos);
        if (!pad) throw new Error("there is no pad near you");
        if (!Number.isInteger(a.slot) || a.slot < 1 || a.slot > pad.n) throw new Error(`the pad has slots 1 to ${pad.n}, not ${a.slot}`);
        const shut = pad.closed?.(a.slot);
        if (shut) throw new Error(shut);
        if (this.count(a.block) < 1) throw new Error(`you have no ${a.block}`);
        if (pad.slots[a.slot - 1] === a.block) throw new Error(slotAlreadyHolds(pad.slots, a.slot, a.block));
        return { ms: t.placeAtMs, commit: () => { this.putIn(pad, a.block, a.slot); return { ok: true, message: `you put ${a.block} in slot ${a.slot}${this.full(pad)}` }; } };
      }
      case "place_pattern": {
        const pad = TextPad.nearest(this.pads, this.pos);
        if (!pad) throw new Error("there is no pad near you");
        if (a.blocks.length > pad.n) throw new Error(`the pad has ${pad.n} slots, and you gave ${a.blocks.length} blocks`);
        const need: Record<string, number> = {};
        for (const block of a.blocks) if (block !== "empty") need[block] = (need[block] ?? 0) + 1;
        for (const [block, n] of Object.entries(need)) if (this.count(block) < n) throw new Error(`you have only ${this.count(block)} ${block}, and the pattern needs ${n}`);
        a.blocks.forEach((block, i) => { const shut = block !== "empty" && pad.slots[i] !== block && pad.closed?.(i + 1); if (shut) throw new Error(shut); });
        // Each block costs what a place_at of it costs; one already in place costs nothing.
        const todo = a.blocks.map((block, i) => ({ block, slot: i + 1 })).filter((e) => e.block !== "empty" && pad.slots[e.slot - 1] !== e.block);
        const laid = a.blocks.filter((b) => b !== "empty").length;
        return { ms: Math.max(t.refusedMs, t.placeAtMs * todo.length), commit: () => {
          for (const e of todo) this.putIn(pad, e.block, e.slot);
          return { ok: true, message: `you laid ${laid} blocks on slots 1 to ${a.blocks.length}${this.full(pad)}` };
        } };
      }
      case "craft":
      case "smelt": {
        // Every recipe Minecraft makes the same way (src/world/recipes.ts); no crafting table or furnace to stand by here.
        const r = RECIPES[a.item], smelt = a.action === "smelt";
        if (!r || (r.at === "furnace") !== smelt) throw new Error(`you cannot ${a.action} ${a.item} here (the text twin ${a.action}s ${Object.keys(RECIPES).filter((k) => (RECIPES[k].at === "furnace") === smelt).join(", ")})`);
        const need = inputsFor(a.item, a.count)!;
        for (const [item, n] of Object.entries(need.from)) if (this.count(item) < n) throw new Error(`you cannot ${a.action} ${a.item} with what you have: it takes ${listItems(need.from)}`);
        return { ms: smelt ? need.times * SMELT_SECONDS * 1000 : t.craftMs, commit: () => {
          for (const [item, n] of Object.entries(need.from)) this.give(item, -n);
          this.give(a.item, r.makes * need.times);
          return { ok: true, message: `you ${smelt ? "smelted" : "crafted"} ${r.makes * need.times} ${a.item}` };
        } };
      }
      case "eat": {
        const points = FOOD_POINTS[a.item];
        if (this.count(a.item) < 1) throw new Error(`you have no ${a.item}`);
        if (points === undefined) throw new Error(`${a.item} is not something you can eat`);
        if (this.bar >= FULL) throw new Error("you are not hungry");
        return { ms: EAT_MS, commit: () => {
          this.give(a.item, -1);
          this.bar = Math.min(FULL, this.bar + points);
          return { ok: true, message: `you ate ${a.item}; food is now ${this.bar}/${FULL}` };
        } };
      }
      case "note":
        throw new Error("a notebook is kept by the runner, not the body");
      default:
        throw new Error(`${a.action} is not possible in the text world`);
    }
  }
}

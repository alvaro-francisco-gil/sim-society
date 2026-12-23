import { Vec3 } from "vec3";
import { parsePos } from "../../sim/people.js";
import { type Exam, type ExamRoom, examSkill } from "../../sim/exam.js";
import { padView } from "../../sim/teach.js";
import type { Box } from "../buildings.js";
import type { MinecraftBody } from "./body.js";
import { Pad, WOOL } from "./pad.js";

/**
 * How high the exam's pads float: over every building and tree, and right above the placement centre, so their chunks
 * are loaded and building them changes only air.
 */
export const EXAM_Y = 280;

/** Where each pad's slot 1 lies: a square grid around the centre, `spacing` blocks between pads, so none is seen up close from another. */
export function examPadOrigins(n: number, center: { x: number; z: number }, slots: number, spacing: number): { x: number; z: number }[] {
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), dx = slots + spacing;
  return Array.from({ length: n }, (_, i) => ({
    x: Math.round(center.x + ((i % cols) - (cols - 1) / 2) * dx - (slots - 1) / 2),
    z: Math.round(center.z + (Math.floor(i / cols) - (rows - 1) / 2) * spacing),
  }));
}

/** An inventory slot as `data get` numbers it, named as `item replace` does: hotbar and main, armour, the other hand. */
export function slotName(n: number): string {
  if (n >= 0 && n <= 35) return `container.${n}`;
  const worn: Record<number, string> = { 100: "armor.feet", 101: "armor.legs", 102: "armor.chest", 103: "armor.head", [-106]: "weapon.offhand" };
  if (!worn[n]) throw new Error(`no inventory slot ${n}`);
  return worn[n];
}

/** A barrel holds 27 stacks and a player at most 41 (36, armour, the other hand). */
const BARREL = 27;

/** What a person's pad is walled with, up to the top of the pad's air: they would see the pads beside theirs, and could
 *  walk off their own. Never a kind of block that is laid. */
const WALL = "smooth_quartz";
const WALL_HEIGHT = 8;

type Rcon = (cmd: string) => string;
type Kept = { at: Vec3; turn?: string; held: string; slots: string[]; pads?: Pad[]; worldStatus?: () => string[] };
type Log = (e: { type: "world" } & Record<string, unknown>) => void;

/** What a body's own client says it holds (hotbar and main), to compare with the server's word. */
const holds = (b: MinecraftBody): string => b.bot.inventory.items().map((i) => `${i.name} ${i.count}`).sort().join(", ");

/**
 * The exam's pads in the world (src/sim/exam.ts). What a student holds and wears waits in two barrels inside its pad's
 * ground, copied stack by stack by the server, so it comes back as it was, damage and dye included. People have no body here:
 * they are seated, read and sent back by the server alone, on a pad with walls. One who is offline as an exam ends gets
 * their things on coming back, while the run lasts.
 */
export class MinecraftExamRoom implements ExamRoom {
  private readonly pads: Map<string, Pad>;
  private readonly kept = new Map<string, Kept>();
  /** People who were offline as their exam ended: looked for until they are back. */
  private owed?: NodeJS.Timeout;
  private seated = new Set<string>();

  constructor(private e: Exam, center: { x: number; z: number }, private bodies: readonly MinecraftBody[], private rcon: Rcon,
    private people: readonly string[] = [], private log: Log = () => {}, private lookMs = 1000) {
    const names = [...bodies.map((b) => b.name), ...people];
    const ground = examSkill(e).testGround, at = examPadOrigins(names.length, center, e.slots, e.spacing);
    this.pads = new Map(names.map((n, i) => [n, new Pad(`exam-${n}`, at[i], e.slots, rcon, ground)]));
  }

  /** What to build, barrels included, to be raised and undone as a building is. */
  boxes(): Box[] {
    return [...this.pads].flatMap(([n, p]) => [...p.boxes(EXAM_Y), ...(this.isPerson(n) ? this.walls(p) : []), ...this.barrels(p).map(([x, y, z]) => ({ x1: x, y1: y, z1: z, x2: x, y2: y, z2: z, block: "barrel" }))]);
  }

  /** The edge of the pad's own ground, walled. */
  private walls(p: Pad): Box[] {
    const { x, z } = p.origin, a = { x1: x - 3, z1: z - 4, x2: x + p.n + 2, z2: z + 4 }, up = { y1: EXAM_Y + 1, y2: EXAM_Y + WALL_HEIGHT, block: WALL };
    return [{ ...a, z2: a.z1, ...up }, { ...a, z1: a.z2, ...up }, { ...a, x2: a.x1, ...up }, { ...a, x1: a.x2, ...up }];
  }

  /** The slots, where blocks may be laid and broken though the grounds' rules hold everywhere else (Grounds.java). */
  kitCommands(): string[] {
    return [...this.pads.values()].map((p) => { const a = p.slot(1), b = p.slot(p.n); return `simkit grounds pad ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z}`; });
  }

  private barrels(p: Pad): [number, number, number][] { return [[p.origin.x, EXAM_Y - 2, p.origin.z], [p.origin.x + 1, EXAM_Y - 2, p.origin.z]]; }

  private isPerson = (name: string): boolean => this.people.includes(name);

  private body(name: string): MinecraftBody { return this.bodies.find((b) => b.name === name)!; }

  private do(cmd: string, ok: RegExp): void {
    const out = this.rcon(cmd);
    if (!ok.test(out)) throw new Error(`exam: ${cmd}: ${out}`);
  }

  /** What one holds and wears, copied to its pad's barrels: the slots, and its stacks in words. */
  private store(n: string): { slots: string[]; held: string } {
    const barrels = this.barrels(this.pads.get(n)!), slots: string[] = [], stacks: string[] = [];
    const data = (i: number, field: string) => /entity data: "?(?:minecraft:)?([-\w]+)/.exec(this.rcon(`data get entity ${n} Inventory[${i}].${field}`))?.[1];
    for (let i = 0; ; i++) {
      const slot = data(i, "Slot");
      if (slot === undefined) break;
      slots.push(slotName(parseInt(slot)));
      if (slots.at(-1)!.startsWith("container.")) stacks.push(`${data(i, "id")} ${parseInt(data(i, "count")!)}`);
    }
    slots.forEach((slot, i) => {
      const [x, y, z] = barrels[Math.floor(i / BARREL)];
      this.do(`item replace block ${x} ${y} ${z} container.${i % BARREL} from entity ${n} ${slot}`, /^Replaced/);
    });
    return { slots, held: stacks.sort().join(", ") };
  }

  /** What `store` put away, back in its slots, and nothing else. */
  private restore(n: string, slots: readonly string[]): void {
    const barrels = this.barrels(this.pads.get(n)!);
    this.rcon(`clear ${n}`);
    slots.forEach((slot, i) => {
      const [x, y, z] = barrels[Math.floor(i / BARREL)];
      this.do(`item replace entity ${n} ${slot} from block ${x} ${y} ${z} container.${i % BARREL}`, /^Replaced/);
    });
  }

  async seat(names: readonly string[]): Promise<void> {
    const { slots, kinds, countedPad } = this.e;
    this.giveOwed();
    this.seated.clear();
    for (const n of names) {
      const pad = this.pads.get(n)!, me = this.isPerson(n) ? undefined : this.body(n);
      if (me) {
        me.halt(); // a walk going on would take it off its pad
        this.kept.set(n, { at: me.bot.entity.position.clone(), ...this.store(n), pads: me.pads, worldStatus: me.worldStatus });
      } else {
        // Still owed their things, or not here: their barrels are left alone.
        const at = this.kept.has(n) ? undefined : this.where(n);
        if (!at) continue;
        this.rcon(`simkit close ${n}`); // what they hold on the cursor or in the crafting grid goes back to their inventory
        const turn = /\[(-?[\d.]+)f, (-?[\d.]+)f\]/.exec(this.rcon(`data get entity ${n} Rotation`));
        this.kept.set(n, { at, ...(turn ? { turn: `${turn[1]} ${turn[2]}` } : {}), ...this.store(n) });
      }
      this.seated.add(n);
      this.rcon(`clear ${n}`);
      pad.clear();
      for (const k of WOOL.slice(0, kinds)) this.rcon(`give ${n} ${k} ${slots}`);
      // People arrive looking at the pad, slot 1 on their left.
      this.tp(n, pad.front.offset(0.5, 0, 0.5), me ? undefined : "180 40");
      if (!me) continue;
      me.pads = [pad];
      me.worldStatus = () => [`your pad: ${padView(pad.read(me.bot), countedPad)}`];
    }
    await this.settled(names, "at its empty pad with its blocks", (n) => {
      const me = this.body(n), pad = this.pads.get(n)!;
      return me.bot.entity.position.distanceTo(pad.front) < 2 && WOOL.slice(0, kinds).every((k) => me.count(k) === slots) && pad.read(me.bot).every((b) => b === "empty");
    });
  }

  read(name: string): string[] | undefined {
    if (!this.seated.has(name)) return undefined;
    const pad = this.pads.get(name)!;
    // Asked of the server, slot by slot: a body's view may trail it by the last block laid.
    return Array.from({ length: pad.n }, (_, i) => {
      const { x, y, z } = pad.slot(i + 1);
      return ["air", ...WOOL].find((b) => /passed/i.test(this.rcon(`execute if block ${x} ${y} ${z} ${b}`)))?.replace(/^air$/, "empty") ?? "unknown";
    });
  }

  async leave(names: readonly string[]): Promise<void> {
    const bodies = names.filter((n) => !this.isPerson(n));
    for (const n of bodies) {
      const me = this.body(n), was = this.kept.get(n);
      if (!was) continue;
      me.halt();
      this.restore(n, was.slots);
      this.tp(n, was.at);
      me.pads = was.pads!;
      me.worldStatus = was.worldStatus;
    }
    this.giveOwed();
    for (const n of this.kept.keys()) if (this.isPerson(n)) this.log({ type: "world", exam: "owed", agent: n, holds: this.kept.get(n)!.held });
    if ([...this.kept.keys()].some(this.isPerson)) this.owed ??= setInterval(() => this.giveOwed(), this.lookMs);
    await this.settled(bodies, "back where it was with what it held", (n) => { const was = this.kept.get(n), me = this.body(n); return !was || (me.bot.entity.position.distanceTo(was.at) < 2 && holds(me) === was.held); });
    for (const n of bodies) this.kept.delete(n);
  }

  /** Every person still at a pad, or back after leaving the world from one, goes back where they stood with their things. */
  private giveOwed(): void {
    for (const [n, was] of [...this.kept]) if (this.isPerson(n)) {
      try {
        if (!this.where(n)) continue;
        this.rcon(`simkit close ${n}`);
        this.restore(n, was.slots);
        this.tp(n, was.at, was.turn);
        this.kept.delete(n);
        const { x, z } = this.pads.get(n)!.origin; // wool they dropped would fall on the campus, or be there in the next exam
        this.rcon(`kill @e[type=item,x=${x - 3},y=${EXAM_Y},z=${z - 4},dx=${this.e.slots + 5},dy=${WALL_HEIGHT},dz=8]`);
      } catch (e) { this.log({ type: "world", exam: "not given back", agent: n, message: (e as Error).message }); }
    }
    if (this.owed && ![...this.kept.keys()].some(this.isPerson)) { clearInterval(this.owed); this.owed = undefined; }
  }

  /** The run ends, or stops in the middle of an exam, and the pads go: nobody is left standing on air without their things. */
  close(): void {
    this.giveOwed();
    if (this.owed) clearInterval(this.owed);
    this.owed = undefined;
  }

  private where(n: string): Vec3 | undefined {
    const p = parsePos(this.rcon(`data get entity ${n} Pos`));
    return p && new Vec3(p.x, p.y, p.z);
  }

  private tp(n: string, p: Vec3, turn?: string): void { this.do(`tp ${n} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)}${turn ? ` ${turn}` : ""}`, /^Teleported/); }

  /** Waits for the bodies' own clients to see it: their next look must be true. */
  private async settled(everyone: readonly string[], what: string, done: (name: string) => boolean): Promise<void> {
    const names = everyone.filter((n) => !this.isPerson(n));
    for (let i = 0; !names.every(done); i++) {
      if (i > 100) throw new Error(`exam: ${names.filter((n) => !done(n)).map((n) => `${n} (at ${this.body(n).bot.entity.position.floored()}, holding ${holds(this.body(n)) || "nothing"}; before the exam ${this.kept.get(n)?.at.floored()}, ${this.kept.get(n)?.held || "nothing"})`).join(", ")} not ${what} within 10 s`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

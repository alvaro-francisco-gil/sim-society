import { Vec3 } from "vec3";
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

type Rcon = (cmd: string) => string;
type Kept = { at: Vec3; held: string; slots: string[]; pads: Pad[]; worldStatus?: () => string[] };

/** What a body's own client says it holds (hotbar and main), to compare with the server's word. */
const holds = (b: MinecraftBody): string => b.bot.inventory.items().map((i) => `${i.name} ${i.count}`).sort().join(", ");

/**
 * The exam's pads in the world (src/sim/exam.ts). What a student holds and wears waits in two barrels inside its pad's
 * ground, copied stack by stack by the server, so it comes back as it was, damage and dye included.
 */
export class MinecraftExamRoom implements ExamRoom {
  private readonly pads: Map<string, Pad>;
  private readonly kept = new Map<string, Kept>();

  constructor(private e: Exam, center: { x: number; z: number }, private bodies: readonly MinecraftBody[], private rcon: Rcon) {
    const ground = examSkill(e).testGround, at = examPadOrigins(bodies.length, center, e.slots, e.spacing);
    this.pads = new Map(bodies.map((b, i) => [b.name, new Pad(`exam-${b.name}`, at[i], e.slots, rcon, ground)]));
  }

  /** What to build, barrels included, to be raised and undone as a building is. */
  boxes(): Box[] {
    return [...this.pads.values()].flatMap((p) => [...p.boxes(EXAM_Y), ...this.barrels(p).map(([x, y, z]) => ({ x1: x, y1: y, z1: z, x2: x, y2: y, z2: z, block: "barrel" }))]);
  }

  /** The slots, where blocks may be laid and broken though the grounds' rules hold everywhere else (Grounds.java). */
  kitCommands(): string[] {
    return [...this.pads.values()].map((p) => { const a = p.slot(1), b = p.slot(p.n); return `simkit grounds pad ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z}`; });
  }

  private barrels(p: Pad): [number, number, number][] { return [[p.origin.x, EXAM_Y - 2, p.origin.z], [p.origin.x + 1, EXAM_Y - 2, p.origin.z]]; }

  private body(name: string): MinecraftBody { return this.bodies.find((b) => b.name === name)!; }

  private do(cmd: string, ok: RegExp): void {
    const out = this.rcon(cmd);
    if (!ok.test(out)) throw new Error(`exam: ${cmd}: ${out}`);
  }

  async seat(names: readonly string[]): Promise<void> {
    const { slots, kinds, countedPad } = this.e;
    for (const n of names) {
      const me = this.body(n), pad = this.pads.get(n)!, barrels = this.barrels(pad);
      me.halt(); // a walk going on would take it off its pad
      const held: string[] = [], stacks: string[] = [];
      const data = (i: number, field: string) => /entity data: "?(?:minecraft:)?([-\w]+)/.exec(this.rcon(`data get entity ${n} Inventory[${i}].${field}`))?.[1];
      for (let i = 0; ; i++) {
        const slot = data(i, "Slot");
        if (slot === undefined) break;
        held.push(slotName(parseInt(slot)));
        if (held.at(-1)!.startsWith("container.")) stacks.push(`${data(i, "id")} ${parseInt(data(i, "count")!)}`);
      }
      held.forEach((slot, i) => {
        const [x, y, z] = barrels[Math.floor(i / BARREL)];
        this.do(`item replace block ${x} ${y} ${z} container.${i % BARREL} from entity ${n} ${slot}`, /^Replaced/);
      });
      this.kept.set(n, { at: me.bot.entity.position.clone(), held: stacks.sort().join(", "), slots: held, pads: me.pads, worldStatus: me.worldStatus });
      this.rcon(`clear ${n}`);
      pad.clear();
      for (const k of WOOL.slice(0, kinds)) this.rcon(`give ${n} ${k} ${slots}`);
      this.tp(n, pad.front.offset(0.5, 0, 0.5));
      me.pads = [pad];
      me.worldStatus = () => [`your pad: ${padView(pad.read(me.bot), countedPad)}`];
    }
    await this.settled(names, "at its empty pad with its blocks", (n) => {
      const me = this.body(n), pad = this.pads.get(n)!;
      return me.bot.entity.position.distanceTo(pad.front) < 2 && WOOL.slice(0, kinds).every((k) => me.count(k) === slots) && pad.read(me.bot).every((b) => b === "empty");
    });
  }

  read(name: string): string[] | undefined {
    const pad = this.pads.get(name)!;
    // Asked of the server, slot by slot: a body's view may trail it by the last block laid.
    return Array.from({ length: pad.n }, (_, i) => {
      const { x, y, z } = pad.slot(i + 1);
      return ["air", ...WOOL].find((b) => /passed/i.test(this.rcon(`execute if block ${x} ${y} ${z} ${b}`)))?.replace(/^air$/, "empty") ?? "unknown";
    });
  }

  async leave(names: readonly string[]): Promise<void> {
    for (const n of names) {
      const me = this.body(n), was = this.kept.get(n), barrels = this.barrels(this.pads.get(n)!);
      if (!was) continue;
      me.halt();
      this.rcon(`clear ${n}`);
      was.slots.forEach((slot, i) => {
        const [x, y, z] = barrels[Math.floor(i / BARREL)];
        this.do(`item replace entity ${n} ${slot} from block ${x} ${y} ${z} container.${i % BARREL}`, /^Replaced/);
      });
      this.tp(n, was.at);
      me.pads = was.pads;
      me.worldStatus = was.worldStatus;
    }
    await this.settled(names, "back where it was with what it held", (n) => { const was = this.kept.get(n), me = this.body(n); return !was || (me.bot.entity.position.distanceTo(was.at) < 2 && holds(me) === was.held); });
    this.kept.clear();
  }

  private tp(n: string, p: Vec3): void { this.do(`tp ${n} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)}`, /^Teleported/); }

  /** Waits for the bodies' own clients to see it: their next look must be true. */
  private async settled(names: readonly string[], what: string, done: (name: string) => boolean): Promise<void> {
    for (let i = 0; !names.every(done); i++) {
      if (i > 100) throw new Error(`exam: ${names.filter((n) => !done(n)).map((n) => `${n} (at ${this.body(n).bot.entity.position.floored()}, holding ${holds(this.body(n)) || "nothing"}; before the exam ${this.kept.get(n)?.at.floored()}, ${this.kept.get(n)?.held || "nothing"})`).join(", ")} not ${what} within 10 s`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

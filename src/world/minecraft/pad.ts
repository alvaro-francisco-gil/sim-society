import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { type Box, fillCommands } from "../buildings.js";

/** The kinds of block a pattern is made of, in a fixed order: a skill with K kinds uses the first K. */
export const WOOL = ["red_wool", "blue_wool", "yellow_wool", "green_wool", "white_wool", "black_wool", "orange_wool", "purple_wool"] as const;

/**
 * A pad: a row of slots on flattened ground, where an agent lays out a pattern of blocks and the
 * world reads it back. The teach-skill task's test bench: what an agent knows is what it can put
 * on a pad alone. Slot 1 is the west end (lowest x); the slots are the air just above a strip of
 * smooth stone, and an agent stands on the grass beside them.
 */
export class Pad {
  private y = 0; // ground level: the slots are at y + 1

  /** ground: the strip under the slots, which a rule may read (teach-skill@2 reverses on sand). */
  constructor(readonly name: string, readonly origin: { x: number; z: number }, readonly n: number, private rcon: (cmd: string) => string, readonly ground = "smooth_stone") {}

  slot(i: number): Vec3 {
    if (!Number.isInteger(i) || i < 1 || i > this.n) throw new Error(`the pad has slots 1 to ${this.n}, not ${i}`);
    return new Vec3(this.origin.x + i - 1, this.y + 1, this.origin.z);
  }

  /** Where an agent stands to reach slot i: two blocks south of it, on the grass. */
  standFor(i: number): Vec3 { return this.slot(i).offset(0, 0, 2); }

  /** Where an agent arrives at the pad: south of its middle. */
  get front(): Vec3 { return this.standFor(Math.ceil(this.n / 2)); }

  get center(): Vec3 { return new Vec3(this.origin.x + (this.n - 1) / 2, this.y + 1, this.origin.z); }

  /** The pad at groundY as boxes, later ones over earlier: level ground around it, and the empty strip of slots. */
  boxes(groundY: number): Box[] {
    this.y = groundY;
    const { x, z } = this.origin, y = groundY, x2 = x + this.n - 1;
    const around = { x1: x - 3, z1: z - 4, x2: x2 + 3, z2: z + 4 };
    return [
      { ...around, y1: y + 1, y2: y + 8, block: "air" },
      { ...around, y1: y, y2: y, block: "grass_block" },
      { ...around, y1: y - 3, y2: y - 1, block: "dirt" },
      { x1: x, y1: y, z1: z, x2, y2: y, z2: z, block: this.ground },
    ];
  }

  /** Flattens the ground around the pad at groundY and lays the strip of slots, empty. */
  build(groundY: number): string[] { return this.boxes(groundY).flatMap(fillCommands).map((c) => this.rcon(c)); }

  /** Empties every slot. */
  clear(): string {
    const a = this.slot(1), b = this.slot(this.n);
    return this.rcon(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} air`);
  }

  /** What each slot holds, "empty" for nothing, read from a bot that has the pad loaded. */
  read(bot: Bot): string[] {
    const out: string[] = [];
    for (let i = 1; i <= this.n; i++) {
      const name = bot.blockAt(this.slot(i))?.name ?? "unknown";
      out.push(name === "air" ? "empty" : name);
    }
    return out;
  }

  /** The pad as an agent sees it: "slot 1 red_wool, slot 2 empty, ...". */
  describe(bot: Bot): string {
    return this.read(bot).map((b, i) => `slot ${i + 1} ${b}`).join(", ");
  }

  /** The nearest pad to a position, if one is within reach of an agent who walks a little. */
  static nearest(pads: readonly Pad[], pos: Vec3, within = 10): Pad | undefined {
    return pads.map((p) => ({ p, d: p.center.distanceTo(pos) })).filter((e) => e.d <= within + e.p.n / 2).sort((a, b) => a.d - b.d)[0]?.p;
  }
}

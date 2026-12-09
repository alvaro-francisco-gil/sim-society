import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";

/**
 * A commons in Minecraft: a grove of tree slots on a flat clearing that the engine owns.
 * GovSim's structure (Piatti et al. 2024) in an embodied world: between seasons the trees
 * still standing regrow by a fixed rule, up to the grove's capacity; cut too many and
 * there is nothing left to regrow from.
 */
export interface GroveConfig {
  /** Slots per side: capacity is side × side trees. */
  side: number;
  /** Blocks between slots; 5 keeps neighbouring crowns apart. */
  spacing: number;
  /** Trees standing at the start. */
  initial: number;
  /** Trees standing next season = min(capacity, floor(standing × growth)). */
  growth: number;
}

export interface Slot { x: number; z: number }

/** Logs in every tree's trunk: felling a tree yields this many. */
export const TRUNK = 4;

export class Grove {
  readonly slots: Slot[];
  readonly capacity: number;
  private y = 0; // the clearing's ground level

  constructor(readonly config: GroveConfig, readonly center: { x: number; z: number }, private rcon: (cmd: string) => string) {
    const half = ((config.side - 1) * config.spacing) / 2;
    this.slots = [];
    for (let i = 0; i < config.side; i++)
      for (let j = 0; j < config.side; j++)
        this.slots.push({ x: Math.round(center.x - half + i * config.spacing), z: Math.round(center.z - half + j * config.spacing) });
    this.capacity = this.slots.length;
  }

  get bounds() {
    const xs = this.slots.map((s) => s.x), zs = this.slots.map((s) => s.z);
    return { x1: Math.min(...xs) - 3, z1: Math.min(...zs) - 3, x2: Math.max(...xs) + 3, z2: Math.max(...zs) + 3 };
  }

  /** Flattens a clearing at the centre's ground level and plants the first trees. */
  build(groundY: number): string[] {
    this.y = groundY;
    const { x1, z1, x2, z2 } = this.bounds;
    const out = [
      this.rcon(`fill ${x1} ${this.y + 1} ${z1} ${x2} ${this.y + 15} ${z2} air`),
      this.rcon(`fill ${x1} ${this.y} ${z1} ${x2} ${this.y} ${z2} grass_block`),
      this.rcon(`fill ${x1} ${this.y - 3} ${z1} ${x2} ${this.y - 1} ${z2} dirt`),
      this.rcon(`kill @e[type=item]`),
    ];
    for (const s of this.slots.slice(0, this.config.initial)) out.push(this.plant(s));
    return out;
  }

  /** Every tree is the same: a bare trunk of TRUNK oak logs, every side open and in reach from
   *  the ground, under a crown of leaves that never decay. Vanilla's oak feature varies in height and puts its top
   *  logs out of reach, so runs would differ by luck of the tree. */
  private plant(s: Slot): string {
    const { x, z } = s, y = this.y;
    this.rcon(`fill ${x - 2} ${y + 1} ${z - 2} ${x + 2} ${y + 10} ${z + 2} air`);
    this.rcon(`fill ${x - 2} ${y + TRUNK + 1} ${z - 2} ${x + 2} ${y + TRUNK + 1} ${z + 2} oak_leaves[persistent=true]`);
    this.rcon(`fill ${x - 1} ${y + TRUNK + 2} ${z - 1} ${x + 1} ${y + TRUNK + 2} ${z + 1} oak_leaves[persistent=true]`);
    return this.rcon(`fill ${x} ${y + 1} ${z} ${x} ${y + TRUNK} ${z} oak_log`);
  }

  /** A tree stands while any log of its trunk does, so felling one takes all its logs, not one.
   *  Read from a bot that has the area loaded. */
  standing(bot: Bot): Slot[] {
    return this.slots.filter((s) => {
      for (let dy = 1; dy <= TRUNK; dy++) if (bot.blockAt(new Vec3(s.x, this.y + dy, s.z))?.name.endsWith("_log")) return true;
      return false;
    });
  }

  /** Next season: the standing trees regrow by the rule into empty slots. Returns the count. */
  regrow(bot: Bot): { before: number; after: number } {
    const alive = this.standing(bot);
    const target = Math.min(this.capacity, Math.floor(alive.length * this.config.growth));
    const empty = this.slots.filter((s) => !alive.includes(s));
    // Remove what is left of cut trees (stumps, floating logs, leaves) before planting.
    for (const s of empty) this.rcon(`fill ${s.x - 2} ${this.y + 1} ${s.z - 2} ${s.x + 2} ${this.y + 10} ${s.z + 2} air replace #minecraft:logs`);
    for (const s of empty.slice(0, target - alive.length)) this.plant(s);
    return { before: alive.length, after: target };
  }
}

/** The highest solid block at (x, z), from what a bot has loaded; with water, a water surface counts too. */
export function groundY(bot: Bot, x: number, z: number, water = false): number {
  for (let y = 200; y > -60; y--) {
    const b = bot.blockAt(new Vec3(x, y, z));
    if (b && ((b.boundingBox === "block" && !b.name.includes("leaves") && !b.name.endsWith("_log")) || (water && b.name === "water"))) return y;
  }
  throw new Error(`no ground at ${x} ${z}: is the area loaded?`);
}

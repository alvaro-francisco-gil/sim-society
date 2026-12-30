/**
 * The open world in words and tables (src/sim/wild.ts, docs/wild.md): what a body feels, the hour of the day, which way
 * things lie, what cooks and what burns. No Minecraft here, so it is tested without one; the acting is in
 * src/world/minecraft/wild.ts.
 */
import { DIRECTIONS } from "../agent/actions.js";
import { solidBlocksOnLine } from "./beacons.js";

export type Direction = (typeof DIRECTIONS)[number];

/** Raw food and other things a furnace turns into something better, beside the engine's own RECIPES. */
export const COOKING: Readonly<Record<string, string>> = {
  cooked_beef: "beef", cooked_porkchop: "porkchop", cooked_mutton: "mutton", cooked_chicken: "chicken", cooked_rabbit: "rabbit",
  iron_ingot: "raw_iron", copper_ingot: "raw_copper", gold_ingot: "raw_gold", cooked_cod: "cod", cooked_salmon: "salmon", baked_potato: "potato", charcoal: "oak_log", glass: "sand", stone: "cobblestone",
};

/** How many items one of a fuel smelts, or undefined for what does not burn here. */
export function burns(item: string): number | undefined {
  if (item === "coal" || item === "charcoal") return 8;
  return /_(log|planks)$/.test(item) ? 1.5 : undefined;
}

/** Crops by what is planted: the block that grows, and the age at which it is ripe. */
export const CROPS: Readonly<Record<string, { block: string; ripe: number }>> = {
  wheat_seeds: { block: "wheat", ripe: 7 }, carrot: { block: "carrots", ripe: 7 }, potato: { block: "potatoes", ripe: 7 }, beetroot_seeds: { block: "beetroots", ripe: 3 },
};

/** What each animal is fed to have young. */
export const FEED: Readonly<Record<string, string>> = { sheep: "wheat", cow: "wheat", goat: "wheat", chicken: "wheat_seeds", pig: "carrot", rabbit: "carrot" };

/** Items gathered from blocks whose drop is a matter of luck, which minecraft-data leaves out. */
export const LUCKY_DROPS: Readonly<Record<string, readonly string[]>> = {
  wheat_seeds: ["short_grass", "tall_grass"], wheat: ["wheat"], potato: ["potatoes"], sweet_berries: ["sweet_berry_bush"],
  apple: ["oak_leaves"], oak_sapling: ["oak_leaves"], birch_sapling: ["birch_leaves"], spruce_sapling: ["spruce_leaves"], flint: ["gravel"],
};

/** A step of one block that way: x grows east, z grows south, as Minecraft has it. */
export function step(d: Direction): { x: number; z: number } {
  const z = d.startsWith("north") ? -1 : d.startsWith("south") ? 1 : 0, x = d.endsWith("east") ? 1 : d.endsWith("west") ? -1 : 0;
  const n = Math.hypot(x, z);
  return { x: x / n, z: z / n };
}

/** Which way something lies from here. */
export function directionTo(from: { x: number; z: number }, to: { x: number; z: number }): Direction {
  const turn = Math.atan2(to.x - from.x, from.z - to.z) / (Math.PI / 4); // 0 north, 2 east
  return DIRECTIONS[((Math.round(turn) % 8) + 8) % 8];
}

/** The hour in words: Minecraft's day starts at 0 (sunrise), it can be slept from 12541, monsters aside it is dark from 13000. */
export function hourWords(timeOfDay: number): string {
  if (timeOfDay < 2000) return "early morning";
  if (timeOfDay < 5000) return "morning";
  if (timeOfDay < 7000) return "around noon";
  if (timeOfDay < 11000) return "afternoon";
  if (timeOfDay < 12541) return "evening, it will soon be dark";
  return timeOfDay < 22500 ? "night" : "the end of the night, it will soon be light";
}

/** Ticks a day, and how long one goes without sleep before it is felt. */
export const DAY_TICKS = 24000;
/** How far off a person in the open world is still seen to be there. */
export const SIGHT_BLOCKS = 48;
const TIRED_TICKS = 16000, WORN_OUT_TICKS = 36000, LONELY_TICKS = 9000;

/** What one with nothing the matter feels. */
export const WELL = "you feel well";

/** What a body feels, as a person would say it, never what to do about it. awake: ticks since it last slept; silent: ticks since anyone last
 *  spoke to it, where there is someone who could; hurtBy: what has hurt it since it last looked. */
export function feelings(b: { food: number; health: number; awake: number; silent?: number; breathless?: boolean; hurtBy?: string }): string {
  const out = [
    b.breathless ? "your head is under water and you cannot breathe" : undefined,
    b.hurtBy ? `you have just been hurt: ${b.hurtBy}` : undefined,
    b.food <= 0 ? "you are starving, and it is killing you" : b.food <= 6 ? "you are very hungry and weak" : b.food <= 13 ? "you are getting hungry" : undefined,
    b.health <= 6 ? "you are badly hurt" : b.health < 14 ? "you are hurt" : undefined,
    b.awake >= WORN_OUT_TICKS ? "you are worn out: you have not slept for more than a day" : b.awake >= TIRED_TICKS ? "you are sleepy" : undefined,
    (b.silent ?? 0) >= LONELY_TICKS ? "you feel lonely: nobody has spoken to you for a long while" : undefined,
  ].filter((x) => x);
  return out.length ? out.join("; ") : WELL;
}

/** Something seen at a distance. */
export interface Sight { name: string; distance: number; direction: Direction }

/** What is around, one entry a kind with its nearest: "3 sheep (nearest 12 blocks north)". */
export function sightsLine(all: readonly Sight[]): string {
  const kinds = new Map<string, Sight[]>();
  for (const s of all) kinds.set(s.name, [...(kinds.get(s.name) ?? []), s]);
  return [...kinds].map(([name, ss]) => {
    const near = ss.reduce((a, b) => (b.distance < a.distance ? b : a));
    return ss.length > 1 ? `${ss.length} ${name} (nearest ${Math.round(near.distance)} blocks ${near.direction})` : `${name} (${Math.round(near.distance)} blocks ${near.direction})`;
  }).join(", ");
}

/** How far one makes out what a block is. */
export const LOOK_BLOCKS = 32;
type Cell = { x: number; y: number; z: number };
/**
 * Whether one standing at `feet` sees the block in a cell: along a straight line to one of its faces, from one's own eyes or
 * leaning over what is beside one. Four people stood round a shaft for a day and a half, unable to name the block at its bottom
 * (haiku-4b, 2026-12-29).
 */
export function seesCell(feet: Cell, cell: Cell, solid: (x: number, y: number, z: number) => boolean): boolean {
  const eye = { x: feet.x, y: feet.y + 1.62, z: feet.z }, [x, y, z] = [eye.x, eye.y, eye.z].map(Math.floor);
  const lean = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => !solid(x + dx, y, z + dz)).map(([dx, dz]) => ({ x: x + dx + 0.5, y: eye.y, z: z + dz + 0.5 }));
  const faces = [[0, 0.49, 0], [0, -0.49, 0], [0.49, 0, 0], [-0.49, 0, 0], [0, 0, 0.49], [0, 0, -0.49]];
  return [eye, ...lean].some((from) => faces.some(([dx, dy, dz]) => solidBlocksOnLine(from, { x: cell.x + 0.5 + dx, y: cell.y + 0.5 + dy, z: cell.z + 0.5 + dz }, solid) === 0));
}

/**
 * The grounds: where students gather what a team project's quests are made of, outside every building
 * (docs/institutions.md, "Gathering in the grounds"). A scenario names patches around the placement centre (a wood,
 * a quarry, reeds by a pond); each kind is laid out the same way in both settings, built in Minecraft beside the
 * campus and undone with it (src/sim/minecraft-run.ts), and kept as cells to collect in the text twin
 * (src/world/text/world.ts). Each night every patch is refilled to its full contents, a block put back only where one
 * is gone and nobody stands (`refillCells`, `refillCommand`). Nothing of a building is ever broken: `inBuilding` says where that is.
 * By hand a block of the grounds breaks at once and drops its item (stone: cobblestone), as the kit plugin makes
 * it in Minecraft (Grounds.java), so gathering needs no tool, which would itself be a quest's item.
 */
import { z } from "zod";
import { type Box, type Cell, type PlacedBuilding, mergeCells } from "./buildings.js";

export const Patch = z.object({
  kind: z.enum(["wood", "quarry", "reeds"]),
  /** How the place is called: "the wood". */
  name: z.string().min(1),
  /** Where it is, in words for the field guide: "east of the campus". */
  where: z.string().min(1),
  /** Its middle, in blocks from the placement centre (as zones are). */
  x: z.number().int(),
  z: z.number().int(),
});
export type Patch = z.infer<typeof Patch>;
export const Grounds = z.array(Patch).min(1);
export type Grounds = z.infer<typeof Grounds>;

/** What each kind of patch holds, by block. */
export const KIND_BLOCKS: Record<Patch["kind"], readonly string[]> = {
  wood: ["oak_log"],
  quarry: ["stone", "coal_ore", "iron_ore", "redstone_ore"],
  reeds: ["sugar_cane", "sand"],
};

/** The item a block of the grounds drops when broken by hand (the plugin's drops, Grounds.java); a block not here drops itself. */
export const DROPS: Record<string, string> = { stone: "cobblestone", coal_ore: "coal", iron_ore: "raw_iron", redstone_ore: "redstone" };
export const dropOf = (block: string): string => DROPS[block] ?? block;

/** The blocks of the grounds that give an item: "cobblestone" is mined from stone; a block's own name gives itself. */
export function blocksFor(itemOrBlock: string): string[] {
  const all = Object.values(KIND_BLOCKS).flat();
  return all.filter((b) => b === itemOrBlock || dropOf(b) === itemOrBlock);
}

/** A collect refused because none of what was asked for is within reach: a wasted turn (`pnpm sim arrivals`). */
export const nothingNear = (what: string, blocks: number): string => `no ${what} within ${blocks} blocks`;
export const NOTHING_NEAR = /^no \S+ within \d+ blocks$/;

/** A patch put at a place: its cells in world coordinates. */
export interface PlacedPatch extends Patch { cx: number; cz: number; cells: Cell[] }

/** How an item is gathered, in words: cobblestone is "mine stone in the quarry", oak_log "cut oak_log in the wood". */
export function gatherWords(item: string, patches: readonly Pick<Patch, "kind" | "name">[]): string | undefined {
  const block = blocksFor(item)[0];
  const p = block && patches.find((q) => KIND_BLOCKS[q.kind].includes(block));
  if (!p) return undefined;
  const verb = p.kind === "wood" ? "cut" : p.kind === "quarry" ? "mine" : "pick";
  return `${verb} ${block} in ${p.name}`;
}

/** The field guide: where in the grounds each material is, with a spot to walk to (go_to). */
export function fieldGuide(patches: readonly PlacedPatch[]): string {
  return patches.map((p) => `${p.name}, ${p.where} around x ${p.cx} z ${p.cz}: ${KIND_BLOCKS[p.kind].map((b) => (dropOf(b) === b ? b : `${b} (gives ${dropOf(b)})`)).join(", ")}`).join("; ");
}

const TREE_SPACING = 5, TRUNK = 4;

/**
 * A patch's cells, laid out around its middle on the ground (groundY: the top solid block's y at a column):
 * - a wood: 8 oaks in two rows, each a trunk of 4 logs under persistent leaves;
 * - a quarry: a mound of stone 8 by 6 and 2 high, its top studded with coal, iron and redstone ore;
 * - reeds: a pond 5 long in a ring of sand, sugar cane 3 tall on the sand beside the water.
 */
export function patchCells(p: Patch, center: { x: number; z: number }, groundY: (x: number, z: number) => number): PlacedPatch {
  const cx = center.x + p.x, cz = center.z + p.z, cells: Cell[] = [];
  const put = (x: number, y: number, z: number, block: string) => cells.push({ x, y, z, block });
  if (p.kind === "wood") {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const x = cx + (i - 1.5) * TREE_SPACING, z = cz + (j - 0.5) * TREE_SPACING, tx = Math.round(x), tz = Math.round(z), g = groundY(tx, tz);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const dy of [TRUNK - 1, TRUNK])
        if (dx || dz) put(tx + dx, g + dy, tz + dz, "oak_leaves[persistent=true]");
      put(tx, g + TRUNK + 1, tz, "oak_leaves[persistent=true]");
      for (let dy = 1; dy <= TRUNK; dy++) put(tx, g + dy, tz, "oak_log");
    }
  } else if (p.kind === "quarry") {
    const g = groundY(cx, cz);
    for (let dx = -4; dx < 4; dx++) for (let dz = -3; dz < 3; dz++) {
      const x = cx + dx, z = cz + dz, k = (((dx * 7 + dz * 3) % 9) + 9) % 9;
      put(x, g + 1, z, "stone");
      put(x, g + 2, z, k === 0 || k === 5 ? "iron_ore" : k === 3 ? "coal_ore" : k === 7 ? "redstone_ore" : "stone");
    }
  } else {
    const g = groundY(cx, cz);
    for (let dx = -3; dx <= 3; dx++) for (let dz = -1; dz <= 1; dz++) {
      const water = dz === 0 && Math.abs(dx) <= 2;
      put(cx + dx, g, cz + dz, water ? "water" : "sand");
    }
    for (let dx = -2; dx <= 2; dx++) for (const dz of [-1, 1]) for (let dy = 1; dy <= 3; dy++) put(cx + dx, g + dy, cz + dz, "sugar_cane");
  }
  return { ...p, cx, cz, cells };
}

/** Every patch of a scenario put down. */
export const placeGrounds = (g: Grounds | undefined, center: { x: number; z: number }, groundY: (x: number, z: number) => number): PlacedPatch[] =>
  (g ?? []).map((p) => patchCells(p, center, groundY));

/** A patch as fill boxes, block by block in the order its cells name them: a pond's water before the cane that needs it. */
export function patchBoxes(p: PlacedPatch): Box[] {
  const blocks = [...new Set(p.cells.map((c) => c.block))];
  return blocks.flatMap((b) => mergeCells(p.cells.filter((c) => c.block === b)));
}

/** The cells one can gather: a patch's blocks of its kind (not leaves, not water). */
export const gatherable = (p: PlacedPatch): Cell[] => p.cells.filter((c) => KIND_BLOCKS[p.kind].includes(c.block));

/** A night's refill of the grounds: each block put back, by block, and those left out because someone stood there. */
export interface Refill { blocks: Record<string, number>; onPlayer: number }

const tally = (cells: readonly Cell[]) => cells.reduce<Record<string, number>>((m, c) => ({ ...m, [c.block]: (m[c.block] ?? 0) + 1 }), {});
const at = (c: Pick<Cell, "x" | "y" | "z">) => `${c.x},${c.y},${c.z}`;

/**
 * The text twin's refill: every gatherable cell of the patches gone from `standing`, in the patches' order (a pond's
 * sand before its cane, a trunk bottom up), but none where someone stands (`occupied`).
 */
export function refillCells(patches: readonly PlacedPatch[], standing: readonly Cell[], occupied: (c: Cell) => boolean): { put: Cell[]; refill: Refill } {
  const there = new Set(standing.map(at));
  const missing = patches.flatMap(gatherable).filter((c) => !there.has(at(c)));
  const put = missing.filter((c) => !occupied(c));
  return { put, refill: { blocks: tally(put), onPlayer: missing.length - put.length } };
}

/**
 * Minecraft's refill, one command a cell: the block put back only where it is gone (`keep`: air) and no player's
 * body is in that block.
 */
export const refillCommand = (c: Cell): string =>
  `execute unless entity @a[x=${c.x},y=${c.y},z=${c.z},dx=0,dy=0,dz=0] run setblock ${c.x} ${c.y} ${c.z} ${c.block} keep`;

/** What the server answered each refill command: "Changed the block" put it back, "Could not set" found it standing,
 *  nothing at all a player in the way; anything else failed. */
export function refillTally(cells: readonly Cell[], outputs: readonly string[]): Refill & { failed: string[] } {
  const put: Cell[] = [], failed: string[] = [];
  let onPlayer = 0;
  cells.forEach((c, i) => {
    const out = outputs[i]?.trim() ?? "";
    if (/^Changed the block/.test(out)) put.push(c);
    else if (!out) onPlayer++;
    else if (!/^Could not set the block/.test(out)) failed.push(`${refillCommand(c)}: ${out}`);
  });
  return { blocks: tally(put), onPlayer, failed };
}

/** A run's log of its grounds: each patch, where, and how many of each block it holds. */
export const groundsRecord = (patches: readonly PlacedPatch[]) => patches.map((p) => ({
  name: p.name, kind: p.kind, x: p.cx, z: p.cz,
  blocks: tally(gatherable(p)),
}));

/** On a building's footprint, walls, floors, furniture and roof included: nothing there is broken. */
export function inBuilding(buildings: readonly Pick<PlacedBuilding, "x1" | "z1" | "x2" | "z2">[], p: { x: number; z: number }): boolean {
  const x = Math.floor(p.x), z = Math.floor(p.z);
  return buildings.some((b) => x >= b.x1 && x <= b.x2 && z >= b.z1 && z <= b.z2);
}

/** What a scenario's grounds need: no patch on a building's zone, none on another. */
export function groundsProblems(g: Grounds, zones: readonly { name: string; x1?: number; z1?: number; x2?: number; z2?: number }[]): string[] {
  const out: string[] = [];
  const half = { wood: 10, quarry: 5, reeds: 4 };
  for (const p of g) for (const z of zones) {
    if (z.x1 === undefined) continue;
    const h = half[p.kind];
    if (p.x + h >= z.x1! && p.x - h <= z.x2! && p.z + h >= z.z1! && p.z - h <= z.z2!) out.push(`${p.name} lies on zone ${z.name}: the grounds are outside it`);
  }
  for (const [i, a] of g.entries()) for (const b of g.slice(i + 1))
    if (Math.abs(a.x - b.x) < half[a.kind] + half[b.kind] && Math.abs(a.z - b.z) < half[a.kind] + half[b.kind]) out.push(`${a.name} and ${b.name} overlap`);
  return out;
}

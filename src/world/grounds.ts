/**
 * The grounds: where students gather what a team project's quests are made of, outside every building
 * (docs/institutions.md, "Gathering in the grounds"). A scenario names patches around the placement centre (a wood,
 * a quarry, reeds by a pond); each kind is laid out the same way in both settings, built in Minecraft beside the
 * campus and undone with it (src/sim/minecraft-run.ts), and kept as cells to collect in the text twin
 * (src/world/text/world.ts). In Minecraft each patch stands on a levelled pad at the floor height of the building
 * nearest it, stretched to meet that building's edge, so the walk out of a door is short and flat (`placeGrounds`
 * with `level`; the wood had stood in a dip 8 blocks down and walks there ran out of time, 2026-12-21). Each night every patch is refilled to its full contents, a block put back only where one
 * is gone and nobody stands (`refillCells`, `refillMinecraft`). Nothing of a building is ever broken: `inBuilding` says where that is.
 * By hand a block of the grounds breaks at once and its item (stone: cobblestone) goes into the hand, as the kit plugin makes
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

/** A collect refused because none of what was asked for is within reach: a wasted turn (`pnpm sim arrivals`), also when
 *  what became of a note beside it follows ("; note not written…"). */
export const nothingNear = (what: string, blocks: number): string => `no ${what} within ${blocks} blocks`;
export const NOTHING_NEAR = /^no \S+ within \d+ blocks(;|$)/;

/** A levelled pad under a patch: grass at `y` over the rectangle, ground under it and clear air above. */
export interface Pad { x1: number; z1: number; x2: number; z2: number; y: number }

/** A patch put at a place: its cells in world coordinates, the spot the field guide sends one to (on its pad, on
 *  the side facing the building, when it has one), and its pad. */
export interface PlacedPatch extends Patch { cx: number; cz: number; spot: { x: number; z: number }; cells: Cell[]; pad?: Pad }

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
  return patches.map((p) => `${p.name}, ${p.where} around x ${p.spot.x} z ${p.spot.z}: ${KIND_BLOCKS[p.kind].map((b) => (dropOf(b) === b ? b : `${b} (gives ${dropOf(b)})`)).join(", ")}`).join("; ");
}

const TREE_SPACING = 5, TRUNK = 4, TREE_ROWS = 4;

/**
 * A patch's cells, laid out around its middle on the ground (groundY: the top solid block's y at a column):
 * - a wood: 16 oaks in four rows of four, each a trunk of 4 logs under persistent leaves (64 logs);
 * - a quarry: a mound of stone 8 by 6 and 2 high, its top studded with coal, iron and redstone ore;
 * - reeds: a pond 5 long in a ring of sand, sugar cane 3 tall on the sand beside the water.
 */
export function patchCells(p: Patch, center: { x: number; z: number }, groundY: (x: number, z: number) => number): PlacedPatch {
  const cx = center.x + p.x, cz = center.z + p.z, cells: Cell[] = [];
  const put = (x: number, y: number, z: number, block: string) => cells.push({ x, y, z, block });
  if (p.kind === "wood") {
    for (let i = 0; i < 4; i++) for (let j = 0; j < TREE_ROWS; j++) {
      const x = cx + (i - 1.5) * TREE_SPACING, z = cz + (j - (TREE_ROWS - 1) / 2) * TREE_SPACING, tx = Math.round(x), tz = Math.round(z), g = groundY(tx, tz);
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
  return { ...p, cx, cz, spot: { x: cx, z: cz }, cells };
}

/** A pad's margin around its patch, the ground laid under its top and the air cleared over it, in blocks. */
export const PAD_MARGIN = 2, PAD_DEPTH = 8, PAD_CLEAR = 20;
/** A pad is stretched to a building's edge at most this far; a patch farther out stands on a pad of its own. */
export const PAD_REACH = 16;

type Footprint = Pick<PlacedBuilding, "x1" | "z1" | "x2" | "z2" | "floorY">;

/**
 * The pad under a patch: its cells' rectangle and a margin, at the floor height of the building nearest it,
 * stretched across the gap to that building's edge when the gap faces it (no more than PAD_REACH), and the spot
 * on it the field guide names: the middle of the patch's side facing the building, a step out.
 */
export function padFor(p: PlacedPatch, buildings: readonly Footprint[]): { pad: Pad; spot: { x: number; z: number } } | undefined {
  if (!buildings.length) return undefined;
  const xs = p.cells.map((c) => c.x), zs = p.cells.map((c) => c.z);
  const box = { x1: Math.min(...xs), z1: Math.min(...zs), x2: Math.max(...xs), z2: Math.max(...zs) };
  const gap = (b: Footprint) => Math.max(b.x1 - box.x2, box.x1 - b.x2, b.z1 - box.z2, box.z1 - b.z2);
  const b = [...buildings].sort((a, c) => gap(a) - gap(c))[0];
  const pad: Pad = { x1: box.x1 - PAD_MARGIN, z1: box.z1 - PAD_MARGIN, x2: box.x2 + PAD_MARGIN, z2: box.z2 + PAD_MARGIN, y: b.floorY };
  const mx = Math.round((box.x1 + box.x2) / 2), mz = Math.round((box.z1 + box.z2) / 2);
  const overX = box.x1 <= b.x2 && box.x2 >= b.x1, overZ = box.z1 <= b.z2 && box.z2 >= b.z1;
  let spot = { x: mx, z: mz };
  if (overX && box.z2 < b.z1) { spot = { x: mx, z: box.z2 + 1 }; if (b.z1 - box.z2 <= PAD_REACH) pad.z2 = b.z1 - 1; }
  else if (overX && box.z1 > b.z2) { spot = { x: mx, z: box.z1 - 1 }; if (box.z1 - b.z2 <= PAD_REACH) pad.z1 = b.z2 + 1; }
  else if (overZ && box.x2 < b.x1) { spot = { x: box.x2 + 1, z: mz }; if (b.x1 - box.x2 <= PAD_REACH) pad.x2 = b.x1 - 1; }
  else if (overZ && box.x1 > b.x2) { spot = { x: box.x1 - 1, z: mz }; if (box.x1 - b.x2 <= PAD_REACH) pad.x1 = b.x2 + 1; }
  return { pad, spot };
}

/**
 * Every patch of a scenario put down. With `level` (Minecraft, where the buildings stand), each on a pad at the
 * floor height of the building nearest it (`padFor`); without (the text twin), on the ground groundY gives.
 */
export function placeGrounds(g: Grounds | undefined, center: { x: number; z: number }, groundY: (x: number, z: number) => number, level?: readonly Footprint[]): PlacedPatch[] {
  return (g ?? []).map((p) => {
    const flat = patchCells(p, center, () => 0), on = level && padFor(flat, level);
    if (!on) return patchCells(p, center, groundY);
    return { ...patchCells(p, center, () => on.pad.y), pad: on.pad, spot: on.spot };
  });
}

/** A pad as fill boxes: the ground under it, grass on top, the air over it cleared. */
export function padBoxes(p: Pad): Box[] {
  const { x1, z1, x2, z2, y } = p;
  return [
    { x1, z1, x2, z2, y1: y - PAD_DEPTH, y2: y - 1, block: "dirt" },
    { x1, z1, x2, z2, y1: y, y2: y, block: "grass_block" },
    { x1, z1, x2, z2, y1: y + 1, y2: y + PAD_CLEAR, block: "air" },
  ];
}

/** A patch as fill boxes, block by block in the order its cells name them: a pond's water before the cane that needs it. */
export function patchBoxes(p: PlacedPatch): Box[] {
  const blocks = [...new Set(p.cells.map((c) => c.block))];
  return blocks.flatMap((b) => mergeCells(p.cells.filter((c) => c.block === b)));
}

/** The grounds as fill boxes: every pad first, so no pad clears a neighbour's patch, then the patches. */
export const groundsBoxes = (patches: readonly PlacedPatch[]): Box[] =>
  [...patches.flatMap((p) => (p.pad ? padBoxes(p.pad) : [])), ...patches.flatMap(patchBoxes)];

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

/** Whether a player's body is in a cell: the server answers "Test passed" or "Test failed". */
export const playerInCommand = (c: Pick<Cell, "x" | "y" | "z">): string => `execute if entity @a[x=${c.x},y=${c.y},z=${c.z},dx=0,dy=0,dz=0]`;
/** A block put back only where it is gone (`keep`: air). */
export const refillCommand = (c: Cell): string => `setblock ${c.x} ${c.y} ${c.z} ${c.block} keep`;

/**
 * Minecraft's refill, two commands a cell: is a player's body in it, and if not, the block set where it is gone.
 * Not one `execute unless entity … run setblock`: a setblock that fails under `execute` answers nothing over RCON,
 * just as a player in the way does, so every block still standing was counted as under someone (164 of 174 cells
 * each night of run 20261221-151250, with everyone asleep in a dorm). Anything but the four known answers failed.
 */
export function refillMinecraft(cells: readonly Cell[], rcon: (cmd: string) => string): Refill & { failed: string[] } {
  const put: Cell[] = [], failed: string[] = [];
  let onPlayer = 0;
  for (const c of cells) {
    const inIt = rcon(playerInCommand(c)).trim();
    if (/^Test passed/.test(inIt)) { onPlayer++; continue; }
    if (!/^Test failed/.test(inIt)) { failed.push(`${playerInCommand(c)}: ${inIt}`); continue; }
    const out = rcon(refillCommand(c)).trim();
    if (/^Changed the block/.test(out)) put.push(c);
    else if (!/^Could not set the block/.test(out)) failed.push(`${refillCommand(c)}: ${out}`);
  }
  return { blocks: tally(put), onPlayer, failed };
}

/** A run's log of its grounds: each patch, where, its pad, and how many of each block it holds. */
export const groundsRecord = (patches: readonly PlacedPatch[]) => patches.map((p) => ({
  name: p.name, kind: p.kind, x: p.cx, z: p.cz, spot: p.spot, ...(p.pad ? { pad: p.pad } : {}),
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

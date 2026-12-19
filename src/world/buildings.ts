/**
 * Parametric buildings (docs/buildings.md): a building occupies a scenario zone, its walls on the
 * zone's edge, and is planned as an ordered list of block boxes, later boxes over earlier ones. The
 * plan is pure, so Minecraft builds it with fill commands and the text twin describes the same
 * building in the same words. What an agent is told is physical only: sizes, materials, the door,
 * how many others are inside; never evaluative words (docs/knowledge/README.md, "Project rules").
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Zone } from "./beacons.js";
import { type Schematic, blockName, isAir, isDoor, isPassable, loadSchematic } from "./schematic.js";

const BlockId = z.string().regex(/^[a-z_]+$/, "a Minecraft block id without namespace, e.g. stone_bricks");
const SIDES = ["north", "south", "east", "west"] as const;
type Side = (typeof SIDES)[number];

export const ParametricBuilding = z.object({
  /** The zone it occupies; agents are told this name, so choose a neutral one unless the name is the variable. */
  zone: z.string(),
  /** Blocks of air between the floor and the ceiling. */
  height: z.number().int().min(2).max(64),
  floor: BlockId.default("stone"),
  walls: BlockId.default("stone"),
  /** The roof and ceiling; the walls' block when absent. */
  roof: BlockId.optional(),
  /** A window, two blocks tall at eye level, every this many blocks along each wall; 0 for none. */
  windows: z.number().int().min(0).default(0),
  windowBlock: BlockId.default("glass"),
  /** Pillars from floor to ceiling on a grid every this many blocks inside. */
  columns: z.object({ every: z.number().int().min(2), block: BlockId.default("stone_bricks") }).optional(),
  door: z.object({ side: z.enum(SIDES).default("south"), width: z.number().int().min(1).default(2) }).default({ side: "south", width: 2 }),
}).strict();
export type ParametricBuilding = z.infer<typeof ParametricBuilding>;

/** A downloaded build: a Sponge `.schem` in SIM_HOME/schematics, its footprint the zone's. */
export const SchematicBuilding = z.object({
  zone: z.string(),
  schematic: z.string().regex(/^[\w.-]+\.schem$/, "a .schem file name in SIM_HOME/schematics"),
}).strict();
export type SchematicBuilding = z.infer<typeof SchematicBuilding>;

export const Building = z.union([SchematicBuilding, ParametricBuilding]);
export type Building = z.infer<typeof Building>;

export const Buildings = z.object({
  /** Minecraft only: put the blocks up. false describes a building that is not there (a channel control). */
  build: z.boolean().default(true),
  /** Give every agent a Place line saying where it is. */
  describe: z.boolean().default(true),
  list: z.array(Building).default([]),
});
export type Buildings = z.infer<typeof Buildings>;

/** Biggest footprint side of a parametric building: the whole building stays in chunks the agents keep loaded. */
export const MAX_SIDE = 64;

export function buildingsProblems(b: Buildings, zones: readonly Zone[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const s of b.list) {
    const z = zones.find((x) => x.name === s.zone);
    if (!z) { out.push(`building on ${s.zone}, which is not a zone`); continue; }
    if (seen.has(s.zone)) out.push(`two buildings on zone ${s.zone}`);
    seen.add(s.zone);
    const w = z.x2 - z.x1 + 1, d = z.z2 - z.z1 + 1;
    if (z.x2 < z.x1 || z.z2 < z.z1) out.push(`zone ${s.zone} must have x1 <= x2 and z1 <= z2 to hold a building`);
    if ("schematic" in s) {
      let found: Schematic;
      try { found = loadSchematic(s.schematic).schematic; } catch (e) { out.push(`building on ${s.zone}: ${s.schematic}: ${(e as Error).message}`); continue; }
      if (found.width !== w || found.length !== d) out.push(`building on ${s.zone}: ${s.schematic} is ${found.width} by ${found.length} blocks (x by z), the zone ${w} by ${d}`);
      continue;
    }
    if (w < 3 || d < 3) out.push(`building on ${s.zone}: a zone of at least 3 by 3 blocks holds walls and a room`);
    if (w > MAX_SIDE || d > MAX_SIDE) out.push(`building on ${s.zone}: at most ${MAX_SIDE} blocks a side`);
    const wall = s.door.side === "north" || s.door.side === "south" ? w : d;
    if (s.door.width > wall - 2) out.push(`building on ${s.zone}: a door ${s.door.width} wide does not fit a wall ${wall} long`);
  }
  return out;
}

export interface Box { x1: number; y1: number; z1: number; x2: number; y2: number; z2: number; block: string }

/** A building put at a place: its zone in world coordinates and its floor's y (a schematic's ground). */
interface Placed {
  name: string;
  x1: number; z1: number; x2: number; z2: number;
  floorY: number;
  /** A parametric building's of the spec alone (the same building anywhere has the same hash); a schematic's of its file. */
  sha256: string;
}
export interface PlacedParametric extends Placed {
  kind: "parametric";
  spec: ParametricBuilding;
  door: { side: Side; x: number; y: number; z: number };
}
export interface PlacedSchematic extends Placed {
  kind: "schematic";
  spec: SchematicBuilding;
  schematic: Schematic;
  /** The schematic's layer that lies at floorY: its own ground. */
  ground: number;
}
export type PlacedBuilding = PlacedParametric | PlacedSchematic;

export function placeBuilding(spec: ParametricBuilding, zone: Zone, floorY: number): PlacedParametric {
  const { x1, z1, x2, z2 } = zone;
  const mx = Math.floor((x1 + x2) / 2), mz = Math.floor((z1 + z2) / 2);
  const side = spec.door.side;
  const door = { side, y: floorY + 1, ...{ north: { x: mx, z: z1 }, south: { x: mx, z: z2 }, west: { x: x1, z: mz }, east: { x: x2, z: mz } }[side] };
  return { kind: "parametric", name: zone.name, spec, x1, z1, x2, z2, floorY, door, sha256: createHash("sha256").update(JSON.stringify(spec)).digest("hex") };
}

/** A schematic's corner at the zone's corner, its own ground (groundLevel) at floorY. */
export function placeSchematic(spec: SchematicBuilding, zone: Zone, floorY: number, schematic = loadSchematic(spec.schematic)): PlacedSchematic {
  const { x1, z1, x2, z2 } = zone;
  return { kind: "schematic", name: zone.name, spec, x1, z1, x2, z2, floorY, sha256: schematic.sha256, schematic: schematic.schematic, ground: groundLevel(schematic.schematic) };
}

/** A schematic's own ground: the most common height of its columns' top surface (water counts), so the terrain it carries meets the world's. */
export function groundLevel(s: Schematic): number {
  const tally = new Map<number, number>();
  for (let x = 0; x < s.width; x++) for (let z = 0; z < s.length; z++) {
    let y = s.height - 1;
    while (y >= 0 && isPassable(blockName(s.palette[s.blocks[x + z * s.width + y * s.width * s.length]]))) y--;
    if (y >= 0) tally.set(y, (tally.get(y) ?? 0) + 1);
  }
  return [...tally].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
}

/** Blocks that fall off or break without their neighbour: placed after everything else, from the bottom up. */
const needsSupport = (name: string): boolean =>
  !isAir(name) && (isPassable(name) || isDoor(name) || /_bed$|lantern|bell$|chain$|sunflower|lilac|peony|dripstone/.test(name));

/** A schematic's every cell but structure voids, as boxes: first what stands on its own, then what hangs on it. */
function schematicBoxes(b: PlacedSchematic): Box[] {
  const s = b.schematic, base = b.floorY - b.ground, steady: Cell[] = [], fragile: Cell[] = [];
  for (let y = 0; y < s.height; y++) for (let z = 0; z < s.length; z++) for (let x = 0; x < s.width; x++) {
    const block = s.palette[s.blocks[x + z * s.width + y * s.width * s.length]], name = blockName(block);
    if (name === "structure_void") continue;
    (needsSupport(name) ? fragile : steady).push({ x: b.x1 + x, y: base + y, z: b.z1 + z, block });
  }
  const byY = (p: Box, q: Box) => p.y1 - q.y1;
  return [...mergeCells(steady).sort(byY), ...mergeCells(fragile).sort(byY)];
}

/** The building's blocks, in the order they are placed. */
export function planBoxes(b: PlacedBuilding): Box[] {
  return b.kind === "schematic" ? schematicBoxes(b) : parametricBoxes(b);
}

/**
 * Where an agent standing at `at` on the footprint is put: the nearest cell it can stand in, on the
 * room's floor clear of columns, or in a schematic on the lowest floor at or above its ground.
 */
export function standingSpot(b: PlacedBuilding, at: { x: number; z: number }): { x: number; y: number; z: number } {
  const free: { x: number; y: number; z: number }[] = [];
  if (b.kind === "parametric") {
    const cells = plannedCells(parametricBoxes(b));
    for (let x = b.x1 + 1; x < b.x2; x++) for (let z = b.z1 + 1; z < b.z2; z++)
      if (cells.get(`${x},${b.floorY + 1},${z}`)?.block === "air" && cells.get(`${x},${b.floorY + 2},${z}`)?.block === "air") free.push({ x, y: b.floorY + 1, z });
  } else {
    const s = b.schematic, name = (x: number, y: number, z: number) => blockName(s.palette[s.blocks[x + z * s.width + y * s.width * s.length]]);
    const clear = (n: string) => isPassable(n) && n !== "water" && n !== "lava";
    for (let x = 0; x < s.width; x++) for (let z = 0; z < s.length; z++)
      for (let y = Math.max(1, b.ground + 1); y < s.height - 1; y++) {
        const under = name(x, y - 1, z);
        if (!isPassable(under) && !isDoor(under) && under !== "water" && under !== "lava" && clear(name(x, y, z)) && clear(name(x, y + 1, z))) {
          free.push({ x: b.x1 + x, y: b.floorY - b.ground + y, z: b.z1 + z });
          break;
        }
      }
  }
  const d = (c: { x: number; z: number }) => Math.hypot(c.x + 0.5 - at.x, c.z + 0.5 - at.z);
  const best = free.sort((p, q) => d(p) - d(q))[0];
  if (!best) throw new Error(`the ${b.name} has no cell to stand in`);
  return best;
}

/** A parametric building's blocks, in order: foundation, floor, walls, hollow room, roof, windows, columns, door, a step outside it. */
function parametricBoxes(b: PlacedParametric): Box[] {
  const s = b.spec, { x1, z1, x2, z2 } = b, F = b.floorY, H = s.height;
  const box = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, block: string): Box =>
    ({ x1: Math.min(ax, bx), y1: Math.min(ay, by), z1: Math.min(az, bz), x2: Math.max(ax, bx), y2: Math.max(ay, by), z2: Math.max(az, bz), block });
  const out: Box[] = [
    box(x1, F - 3, z1, x2, F, z2, s.floor),
    box(x1, F + 1, z1, x2, F + H, z2, s.walls),
    box(x1 + 1, F + 1, z1 + 1, x2 - 1, F + H, z2 - 1, "air"),
    box(x1, F + H + 1, z1, x2, F + H + 1, z2, s.roof ?? s.walls),
  ];
  if (s.windows > 0 && H >= 3) {
    const top = F + Math.min(3, H - 1);
    for (let x = x1 + s.windows; x < x2; x += s.windows) for (const z of [z1, z2]) out.push(box(x, F + 2, z, x, top, z, s.windowBlock));
    for (let z = z1 + s.windows; z < z2; z += s.windows) for (const x of [x1, x2]) out.push(box(x, F + 2, z, x, top, z, s.windowBlock));
  }
  if (s.columns) {
    const e = s.columns.every;
    for (let x = x1 + e; x < x2 - 1; x += e) for (let z = z1 + e; z < z2 - 1; z += e) out.push(box(x, F + 1, z, x, F + H, z, s.columns.block));
  }
  const w = s.door.width, lo = -Math.floor((w - 1) / 2), hi = lo + w - 1, dh = F + Math.min(H, 3);
  const { x, z } = b.door;
  // Along the wall the door spans lo..hi; outward from it, a 3-block step of floor with clear air above.
  const along = (a: number, c: number, out1: number, out2: number, y1: number, y2: number, block: string) =>
    b.door.side === "north" || b.door.side === "south" ? box(x + a, y1, z + out1, x + c, y2, z + out2, block) : box(x + out1, y1, z + a, x + out2, y2, z + c, block);
  const dir = b.door.side === "south" || b.door.side === "east" ? 1 : -1;
  out.push(along(lo, hi, 0, 0, F + 1, dh, "air"));
  out.push(along(lo, hi, dir, 3 * dir, F - 3, F, s.floor));
  out.push(along(lo, hi, dir, 3 * dir, F + 1, dh, "air"));
  return out;
}

/**
 * A zone's edge as markers only, no building: a fence post on every other cell of the edge, so anyone
 * walks through the gaps, and a corner post of `corner` two blocks high. Each stands on the ground
 * under it, `groundY` being the top solid block there.
 */
export function zoneFence(zone: Zone, corner: string, groundY: (x: number, z: number) => number, post = "oak_fence"): Box[] {
  const { x1, z1, x2, z2 } = zone;
  const edge: { x: number; z: number }[] = [];
  for (let x = x1; x < x2; x++) edge.push({ x, z: z1 });
  for (let z = z1; z < z2; z++) edge.push({ x: x2, z });
  for (let x = x2; x > x1; x--) edge.push({ x, z: z2 });
  for (let z = z2; z > z1; z--) edge.push({ x: x1, z });
  const isCorner = (c: { x: number; z: number }) => (c.x === x1 || c.x === x2) && (c.z === z1 || c.z === z2);
  return edge.filter((c, i) => i % 2 === 0 || isCorner(c))
    .map((c) => {
      const y = groundY(c.x, c.z) + 1;
      return { x1: c.x, z1: c.z, x2: c.x, z2: c.z, y1: y, y2: isCorner(c) ? y + 1 : y, block: isCorner(c) ? corner : post };
    });
}

/** The fill command's limit on blocks changed at once. */
export const FILL_LIMIT = 32768;

/** One box as fill commands within the limit: split into slabs along y, then along x if a layer is too big. */
export function fillCommands(b: Box): string[] {
  const nx = b.x2 - b.x1 + 1, nz = b.z2 - b.z1 + 1, layer = nx * nz;
  if (layer > FILL_LIMIT) {
    const step = Math.floor(FILL_LIMIT / nz);
    const out: string[] = [];
    for (let x = b.x1; x <= b.x2; x += step) out.push(...fillCommands({ ...b, x1: x, x2: Math.min(b.x2, x + step - 1) }));
    return out;
  }
  const step = Math.floor(FILL_LIMIT / layer), out: string[] = [];
  for (let y = b.y1; y <= b.y2; y += step) out.push(`fill ${b.x1} ${y} ${b.z1} ${b.x2} ${Math.min(b.y2, y + step - 1)} ${b.z2} ${b.block}`);
  return out;
}

export interface Cell { x: number; y: number; z: number; block: string }

/** Every cell the boxes set, with the block it ends as (later boxes win). */
export function plannedCells(boxes: readonly Box[]): Map<string, Cell> {
  const cells = new Map<string, Cell>();
  for (const b of boxes)
    for (let y = b.y1; y <= b.y2; y++) for (let z = b.z1; z <= b.z2; z++) for (let x = b.x1; x <= b.x2; x++)
      cells.set(`${x},${y},${z}`, { x, y, z, block: b.block });
  return cells;
}

/** Cells merged greedily into boxes of one block: runs along x, then rows along z, then slabs along y. */
export function mergeCells(cells: Iterable<Cell>): Box[] {
  const byYZ = new Map<string, Cell[]>();
  for (const c of cells) {
    const k = `${c.y},${c.z}`;
    (byYZ.get(k) ?? byYZ.set(k, []).get(k)!).push(c);
  }
  const runs: Box[] = [];
  for (const row of byYZ.values()) {
    row.sort((a, b) => a.x - b.x);
    let cur: Box | undefined;
    for (const c of row) {
      if (cur && c.x === cur.x2 + 1 && c.block === cur.block) { cur.x2 = c.x; continue; }
      cur = { x1: c.x, x2: c.x, y1: c.y, y2: c.y, z1: c.z, z2: c.z, block: c.block };
      runs.push(cur);
    }
  }
  const grow = (boxes: Box[], axis: "z" | "y"): Box[] => {
    const lo = axis === "z" ? "z1" : "y1", hi = axis === "z" ? "z2" : "y2";
    const key = (b: Box) => axis === "z" ? `${b.x1},${b.x2},${b.y1},${b.y2},${b.block}` : `${b.x1},${b.x2},${b.z1},${b.z2},${b.block}`;
    const open = new Map<string, Box>(), out: Box[] = [];
    for (const b of [...boxes].sort((p, q) => p[lo] - q[lo])) {
      const k = key(b), prev = open.get(k);
      if (prev && prev[hi] + 1 === b[lo]) { prev[hi] = b[hi]; continue; }
      const copy = { ...b };
      open.set(k, copy);
      out.push(copy);
    }
    return out;
  };
  return grow(grow(runs, "z"), "y");
}

const words = (block: string) => block.replace(/_/g, " ");

const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
function direction(dx: number, dz: number): string {
  const a = Math.atan2(dz, dx); // +x east, +z south
  return COMPASS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}

/** Inside the walls: in a cell of the room, not of a wall. */
export function inside(b: { x1: number; z1: number; x2: number; z2: number }, p: { x: number; z: number }): boolean {
  return p.x >= b.x1 + 1 && p.x < b.x2 && p.z >= b.z1 + 1 && p.z < b.z2;
}

const people = (n: number, inside: string, start = false) => n === 0 ? `${start ? "Nobody" : "nobody"} else is ${inside}` : n === 1 ? `1 other is ${inside}` : `${n} others are ${inside}`;

/** Within this many blocks outdoors counts as "near you", as the Seen line's range. */
export const NEAR_BLOCKS = 16;
/** Outdoors with no building closer than this, the line says so instead of naming the buildings. */
export const OPEN_BLOCKS = 64;

/** Where the agent stands: its position and, when the world knows it, the block under its feet. */
export interface Standing { x: number; y?: number; z: number; ground?: string }

/**
 * Where an agent is, in physical words: the building it is inside (size, ceiling, materials, door,
 * others inside), or outdoors (ground, sky, the buildings around or that there are none near, others
 * near). The two lines carry matching facts and are about the same length, so a condition is not
 * told apart by how much it is told (D-place).
 */
export function describePlace(buildings: readonly PlacedBuilding[], me: Standing, others: readonly { x: number; z: number }[]): string {
  const within = buildings.find((b) => inside(b, me));
  const size = (b: PlacedBuilding) => `${b.x2 - b.x1 + 1} by ${b.z2 - b.z1 + 1} blocks`;
  const door = (b: PlacedParametric) => `the door is on the ${b.door.side} side, at ${b.door.x} ${b.door.y} ${b.door.z}`;
  const high = (b: PlacedSchematic) => `built ${b.schematic.height - b.ground - 1} blocks above the ground`;
  if (within) {
    const n = others.filter((o) => inside(within, o)).length;
    if (within.kind === "schematic") return `You are within the ${within.name}: ${size(within)}, ${high(within)}. ${people(n, "within it", true)}.`;
    const s = within.spec;
    const parts = [`${words(s.floor)} floor`, `${words(s.walls)} walls`, s.windows > 0 && s.height >= 3 ? `${words(s.windowBlock)} windows` : "no windows",
      s.columns ? `${words(s.columns.block)} columns` : "no columns"];
    return `You are inside the ${within.name}: ${size(within)}, the ceiling ${s.height} blocks above the floor; ${parts.join(", ")}; ${door(within)}. ${people(n, "inside", true)}.`;
  }
  const dist = (b: PlacedBuilding) => Math.round(Math.hypot(Math.max(b.x1 - me.x, 0, me.x - (b.x2 + 1)), Math.max(b.z1 - me.z, 0, me.z - (b.z2 + 1))));
  const near = others.filter((o) => Math.hypot(o.x - me.x, o.z - me.z) <= NEAR_BLOCKS).length;
  const open = buildings.some((b) => dist(b) <= OPEN_BLOCKS) ? "" : `no building within ${OPEN_BLOCKS} blocks of you, `;
  const ground = me.ground ? `${words(me.ground)} ground` : "the ground";
  const at = me.y === undefined ? "" : `; you stand at ${Math.floor(me.x)} ${Math.floor(me.y)} ${Math.floor(me.z)}`;
  const head = `You are outdoors: ${open}the open sky above you; ${ground}, no walls, no windows, no columns${at}. ${people(near, `within ${NEAR_BLOCKS} blocks of you`, true)}.`;
  if (open) return head;
  const far = buildings.map((b) => {
    const n = others.filter((o) => inside(b, o)).length, there = `${n === 1 ? "1 person is" : `${n} people are`} ${b.kind === "schematic" ? "within it" : "inside"}`;
    const what = b.kind === "schematic" ? `${size(b)}, ${high(b)}` : `${size(b)}, the ceiling ${b.spec.height} blocks above its floor`;
    const where = `is ${dist(b)} blocks to the ${direction((b.x1 + b.x2 + 1) / 2 - me.x, (b.z1 + b.z2 + 1) / 2 - me.z)}`;
    return { dist: dist(b), text: `The ${b.name} (${what}) ${where}; ${b.kind === "schematic" ? "" : `${door(b)}; `}${there}.` };
  }).sort((a, b) => a.dist - b.dist);
  return [head, ...far.map((f) => f.text)].join(" ");
}

/** Every building of a scenario at its place, given its zones in world coordinates and the floor's y under a point. */
export function placeAll(b: Buildings | undefined, zones: readonly Zone[], floorY: (x: number, z: number) => number): PlacedBuilding[] {
  return (b?.list ?? []).map((spec): PlacedBuilding => {
    const zone = zones.find((z) => z.name === spec.zone)!;
    const y = floorY(Math.floor((zone.x1 + zone.x2) / 2), Math.floor((zone.z1 + zone.z2) / 2));
    return "schematic" in spec ? placeSchematic(spec, zone, y) : placeBuilding(spec, zone, y);
  });
}

/** What the log and the manifest keep of each building. */
export function buildingRecord(b: PlacedBuilding, built: boolean) {
  const common = { name: b.name, sha256: b.sha256, spec: b.spec, bounds: { x1: b.x1, z1: b.z1, x2: b.x2, z2: b.z2 }, floorY: b.floorY, built };
  return b.kind === "schematic"
    ? { ...common, size: { width: b.schematic.width, height: b.schematic.height, length: b.schematic.length }, ground: b.ground }
    : { ...common, door: b.door };
}

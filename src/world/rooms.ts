/**
 * The rooms map of a schematic (docs/buildings.md, "The rooms map"): every indoor space, per floor level,
 * found from the blocks alone. A cell is walkable when a body fits (passable at its level and the one
 * above), it stands on something solid and something solid is overhead within ROOF_BLOCKS. Walls and
 * doors split the walkable cells of a level into spaces (4-connected); each is described by its boxes,
 * size, ceiling, doors and the furniture touching it, and given a suggested kind. The map derives from the
 * build, so it stays in SIM_HOME; the names given to its spaces are committed in scenarios/rooms/ and hold
 * only for the file whose sha256 they name.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { z } from "zod";
import { type Schematic, blockName, isDoor, isPassable, loadSchematic, schematicsDir } from "./schematic.js";

/** Solid within this many blocks above a body's head counts as a roof. */
export const ROOF_BLOCKS = 15;
/** A level is a floor when it has at least this many walkable cells and more than the levels beside it. */
const LEVEL_CELLS = 25;
/** Smaller walkable pockets (under stairs, in a window niche) are not spaces. */
export const MIN_SPACE_CELLS = 6;
/** A space with at least this many furniture blocks touching it counts as furnished. */
export const FURNISHED = 3;

const FURNITURE = ["bookshelf", "lectern", "chest", "barrel", "_bed", "crafting_table", "furnace", "smoker", "anvil", "cauldron",
  "enchanting", "loom", "cartography", "smithing", "stonecutter", "grindstone", "brewing", "jukebox", "note_block", "flower_pot",
  "potted_", "carpet", "candle", "lantern", "lamp", "decorated_pot", "bell", "composter", "beehive", "campfire", "banner", "_sign"];
/** Furniture tallied by what it says about a room; the rest only counts towards "furnished". */
const TALLY: Record<string, RegExp> = {
  beds: /_bed$/, lecterns: /^lectern$/, bookshelves: /bookshelf/, cooking: /furnace|smoker|cauldron|campfire/,
  tables: /crafting_table|_fence$|_pressure_plate$/, seats: /_stairs$/,
};
export const KINDS = ["dorm", "classroom", "library", "canteen", "corridor", "room"] as const;
export type Kind = (typeof KINDS)[number];

export interface Space {
  /** Stable for the same file: `<floor>-<n>`, n in order of each space's first cell (by z, then x). */
  id: string;
  /** 1 for the lowest floor level found. */
  floor: number;
  /** The schematic's y a body stands at (feet), above the floor's blocks. */
  level: number;
  cells: number;
  /** Blocks of clear air above the feet, the most common over the space's cells. */
  ceiling: number;
  bounds: { x1: number; z1: number; x2: number; z2: number };
  /** Boxes covering exactly the space's cells, `[x1, y1, z1, x2, y2, z2]` from the feet to under the ceiling. */
  boxes: [number, number, number, number, number, number][];
  /** Door blocks (lower halves) and fence gates at the space's level beside its cells. */
  doors: { x: number; y: number; z: number }[];
  /** Furniture blocks within one cell of the space, at its level or the one above: all of them, and by tally. */
  furniture: number;
  tally: Record<string, number>;
  kind: Kind;
}

export interface RoomsMap {
  schematic: string;
  sha256: string;
  size: { width: number; height: number; length: number };
  levels: number[];
  spaces: Space[];
}

/** The kind its furniture suggests: the strongest sign of beds, lecterns, bookshelves or cooking at tables; else its shape. */
export function suggestKind(tally: Record<string, number>, bounds: Space["bounds"]): Kind {
  const score: [Kind, number][] = [
    ["dorm", (tally.beds ?? 0) / 2],
    ["classroom", tally.lecterns ?? 0],
    ["library", (tally.bookshelves ?? 0) / 4],
    ["canteen", (tally.cooking ?? 0) > 0 && (tally.tables ?? 0) >= 2 ? (tally.cooking ?? 0) + (tally.tables ?? 0) / 2 : 0],
  ];
  const [best, n] = score.sort((a, b) => b[1] - a[1])[0];
  if (n >= 1) return best;
  const w = bounds.x2 - bounds.x1 + 1, l = bounds.z2 - bounds.z1 + 1;
  return Math.min(w, l) <= 3 && Math.max(w, l) >= 8 ? "corridor" : "room";
}

export function findRooms(s: Schematic, file: string, sha256: string): RoomsMap {
  const W = s.width, H = s.height, L = s.length, WL = W * L, N = WL * H;
  const names = s.palette.map(blockName);
  // Stairs count as passable: indoors they are mostly seats, and a row of them must not split a classroom.
  const pass = names.map((n) => isPassable(n) || n.endsWith("_stairs")), door = names.map(isDoor), furn = names.map((n) => FURNITURE.some((k) => n.includes(k)));
  const tallyOf = names.map((n) => Object.entries(TALLY).filter(([, re]) => re.test(n)).map(([k]) => k));
  const lowerDoor = s.palette.map((st, i) => door[i] && !st.includes("half=upper"));
  const P = (i: number) => pass[s.blocks[i]], D = (i: number) => door[s.blocks[i]], solid = (i: number) => !P(i) && !D(i);

  // Solid cells below each cell's top, per column, to test "roofed" in constant time.
  const below = new Uint16Array(N + WL);
  for (let y = 0; y < H; y++) for (let c = 0; c < WL; c++) below[(y + 1) * WL + c] = below[y * WL + c] + (solid(y * WL + c) ? 1 : 0);
  const solidIn = (c: number, y1: number, y2: number) => below[Math.min(H, y2) * WL + c] - below[Math.min(H, y1) * WL + c];

  const walk = new Uint8Array(N), counts = new Array<number>(H).fill(0);
  for (let y = 1; y < H - 1; y++) for (let c = 0; c < WL; c++) {
    const i = y * WL + c;
    if (P(i) && (P(i + WL) || D(i + WL)) && solid(i - WL) && solidIn(c, y + 2, y + 2 + ROOF_BLOCKS) > 0) { walk[i] = 1; counts[y]++; }
  }
  const levels: number[] = [];
  for (let y = 1; y < H - 1; y++) if (counts[y] >= LEVEL_CELLS && counts[y] >= counts[y - 1] && counts[y] >= (counts[y + 1] ?? 0)) levels.push(y);

  const spaces: Space[] = [];
  levels.forEach((y, li) => {
    const label = new Int32Array(WL).fill(-1), groups: number[][] = [];
    for (let c = 0; c < WL; c++) {
      if (!walk[y * WL + c] || label[c] >= 0) continue;
      const cells = [c];
      label[c] = groups.length;
      for (let k = 0; k < cells.length; k++) {
        const q = cells[k], x = q % W, z = (q - x) / W;
        for (const [nx, nz] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
          const n = nz * W + nx;
          if (nx >= 0 && nx < W && nz >= 0 && nz < L && walk[y * WL + n] && label[n] < 0) { label[n] = groups.length; cells.push(n); }
        }
      }
      groups.push(cells);
    }
    let n = 0;
    for (const [g, cells] of groups.entries()) {
      if (cells.length < MIN_SPACE_CELLS) continue;
      const near = new Set<number>(), doors: Space["doors"] = [], seenDoor = new Set<number>();
      for (const q of cells) {
        const x = q % W, z = (q - x) / W;
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nx >= W || nz < 0 || nz >= L) continue;
          const c = nz * W + nx;
          near.add(c);
          if ((dx === 0) !== (dz === 0) && !seenDoor.has(c) && lowerDoor[s.blocks[y * WL + c]]) { seenDoor.add(c); doors.push({ x: nx, y, z: nz }); }
        }
      }
      let furniture = 0;
      const tally: Record<string, number> = {};
      for (const c of near) for (const yy of [y, y + 1]) {
        const b = s.blocks[yy * WL + c];
        if (!furn[b] && !tallyOf[b].length) continue;
        if (furn[b]) furniture++;
        for (const k of tallyOf[b]) tally[k] = (tally[k] ?? 0) + 1;
      }
      const heights = new Map<number, number>();
      for (const q of cells) {
        let h = 0;
        while (y + h < H && !solid((y + h) * WL + q)) h++;
        heights.set(h, (heights.get(h) ?? 0) + 1);
      }
      const ceiling = [...heights].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
      const xs = cells.map((q) => q % W), zs = cells.map((q) => Math.floor(q / W));
      const bounds = { x1: Math.min(...xs), z1: Math.min(...zs), x2: Math.max(...xs), z2: Math.max(...zs) };
      spaces.push({
        id: `${li + 1}-${++n}`, floor: li + 1, level: y, cells: cells.length, ceiling, bounds,
        boxes: rectangles(cells, W, label, g).map(([x1, z1, x2, z2]) => [x1, y, z1, x2, y + ceiling - 1, z2]),
        doors: doors.sort((a, b) => a.z - b.z || a.x - b.x), furniture, tally, kind: suggestKind(tally, bounds),
      });
    }
  });
  return { schematic: file, sha256, size: { width: W, height: H, length: L }, levels, spaces };
}

/** A space's cells as rectangles `[x1, z1, x2, z2]`: runs along x, merged along z where they line up. */
function rectangles(cells: number[], W: number, label: Int32Array, g: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], open = new Map<string, [number, number, number, number]>();
  const rows = new Map<number, number[]>();
  for (const q of cells) { const z = Math.floor(q / W); (rows.get(z) ?? rows.set(z, []).get(z)!).push(q % W); }
  for (const z of [...rows.keys()].sort((a, b) => a - b)) {
    const xs = rows.get(z)!.sort((a, b) => a - b);
    for (let i = 0; i < xs.length;) {
      let j = i;
      while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
      const key = `${xs[i]},${xs[j]}`, prev = open.get(key);
      if (prev && prev[3] === z - 1 && label[(z - 1) * W + xs[i]] === g) prev[3] = z;
      else { const r: [number, number, number, number] = [xs[i], z, xs[j], z]; open.set(key, r); out.push(r); }
      i = j + 1;
    }
  }
  return out;
}

/**
 * Writes `<name>.rooms.json` beside a schematic (a path, or a name in SIM_HOME/schematics), one space per
 * line, so the spaces are easy to read when naming them.
 */
export function writeRoomsMap(file: string): { path: string; map: RoomsMap } {
  const schem = existsSync(file) ? resolve(file) : resolve(schematicsDir(), file);
  const { schematic, sha256 } = loadSchematic(schem);
  const path = schem.replace(/\.schem$/, "") + ".rooms.json";
  const map = findRooms(schematic, basename(schem), sha256);
  const { spaces, ...head } = map;
  writeFileSync(path, JSON.stringify(head, null, 2).replace(/\n}$/, `,\n  "spaces": [\n${spaces.map((r) => `    ${JSON.stringify(r)}`).join(",\n")}\n  ]\n}\n`));
  return { path, map };
}

/** Where scenarios name their room names files from. */
export const SCENARIOS_DIR = resolve(import.meta.dirname, "..", "..", "scenarios");

export const RoomName = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, "lowercase words and numbers joined by -, e.g. classroom-3");

/**
 * The names given to a schematic's spaces, committed beside the scenarios: space id → name, with the
 * space's cell count as a check, for the file of the given sha256 only. Space ids are stable for the
 * same file and the same reader; a name lands on another space only if either changed, and then the
 * sha256 or a cell count no longer matches and loading fails.
 */
export const RoomNames = z.object({
  schematic: z.string(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  rooms: z.record(z.string().regex(/^\d+-\d+$/), z.object({ name: RoomName, cells: z.number().int().min(1) }).strict()),
}).strict();
export type RoomNames = z.infer<typeof RoomNames>;

/** A space with its given name (null when none) and its storey: 1 for the lowest above the ground at its place, null below the ground. */
export interface NamedSpace extends Space { name: string | null; storey: number | null }

export interface NamedRooms {
  map: RoomsMap;
  spaces: NamedSpace[];
  /** The names file's own sha256, absent without one. */
  namesSha256?: string;
}

/** A lower floor level counts towards a space's storey when it lies under at least this share of its cells. */
const UNDER_SHARE = 0.1;

/**
 * Each space's storey: 1 + the floor levels above `ground` (the schematic's ground layer) that lie under
 * at least UNDER_SHARE of its cells. A campus holds buildings of different storey heights, so a level's
 * rank over the whole build is not the floor a person would say they are on; and a hall above a few
 * rooms is on the floor above them, though most of it stands over walls and machinery.
 */
export function storeys(spaces: readonly Space[], width: number, ground: number): Map<string, number | null> {
  const columns = new Map<number, Set<number>>();
  const cellsOf = (r: Space) => r.boxes.flatMap(([x1, , z1, x2, , z2]) => {
    const out: number[] = [];
    for (let x = x1; x <= x2; x++) for (let z = z1; z <= z2; z++) out.push(x + z * width);
    return out;
  });
  for (const r of spaces) if (r.level > ground) for (const c of cellsOf(r)) (columns.get(c) ?? columns.set(c, new Set()).get(c)!).add(r.level);
  return new Map(spaces.map((r) => {
    if (r.level <= ground) return [r.id, null];
    const under = new Map<number, number>();
    for (const c of cellsOf(r)) for (const l of columns.get(c) ?? []) if (l < r.level) under.set(l, (under.get(l) ?? 0) + 1);
    return [r.id, 1 + [...under.values()].filter((n) => n >= UNDER_SHARE * r.cells).length];
  }));
}

/** The names put on a map's spaces; throws when they were given for another file, name a space it lacks, or a space of another size. */
export function nameSpaces(map: RoomsMap, names: RoomNames | undefined, ground: number): NamedSpace[] {
  const floors = storeys(map.spaces, map.size.width, ground);
  if (names) {
    if (names.sha256 !== map.sha256) throw new Error(`the room names for ${names.schematic} were given for sha256 ${names.sha256.slice(0, 12)}, and ${map.schematic} is ${map.sha256.slice(0, 12)}`);
    const seen = new Set<string>();
    for (const [id, { name, cells }] of Object.entries(names.rooms)) {
      const r = map.spaces.find((s) => s.id === id);
      if (!r) throw new Error(`room ${name} names space ${id}, which ${map.schematic} does not have`);
      if (r.cells !== cells) throw new Error(`room ${name} names space ${id} of ${cells} cells, and that space has ${r.cells}: the map changed, so check the names`);
      if (seen.has(name)) throw new Error(`two spaces are named ${name}`);
      seen.add(name);
    }
  }
  return map.spaces.map((r) => ({ ...r, name: names?.rooms[r.id]?.name ?? null, storey: floors.get(r.id) ?? null }));
}

const named = new Map<string, NamedRooms>();

/**
 * A schematic's spaces with their names (`names`, a file under scenarios/, or none), found from the
 * blocks each time (half a second for the campus) rather than read from a rooms map that may be stale.
 */
export function namedRooms(file: string, ground: number, names?: string): NamedRooms {
  const { schematic, sha256 } = loadSchematic(file);
  const key = `${sha256}:${ground}:${names ?? ""}`;
  const cached = named.get(key);
  if (cached) return cached;
  const raw = names === undefined ? undefined : readFileSync(resolve(SCENARIOS_DIR, names));
  const given = raw && RoomNames.parse(JSON.parse(raw.toString("utf8")));
  const map = findRooms(schematic, basename(file), sha256);
  const out = { map, spaces: nameSpaces(map, given, ground), ...(raw ? { namesSha256: createHash("sha256").update(raw).digest("hex") } : {}) };
  named.set(key, out);
  return out;
}

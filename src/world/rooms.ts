/**
 * The rooms map of a schematic (docs/buildings.md, "The rooms map"): every indoor space, per floor level,
 * found from the blocks alone. A cell is walkable when a body fits (passable at its level and the one
 * above), it stands on something solid and something solid is overhead within ROOF_BLOCKS. Walls and
 * doors split the walkable cells of a level into spaces (4-connected); each is described by its boxes,
 * size, ceiling, doors and the furniture touching it, and given a suggested kind. Names are a person's to
 * give, kept in the same file across reruns.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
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
  /** The person-given name; null until given. */
  name: string | null;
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
        id: `${li + 1}-${++n}`, name: null, floor: li + 1, level: y, cells: cells.length, ceiling, bounds,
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
 * The map to write, keeping the names a person gave in `before` (same file, same space ids). A map of a
 * different file with names given is not overwritten: the names would land on the wrong spaces.
 */
export function keepNames(map: RoomsMap, before: RoomsMap | undefined): RoomsMap {
  if (!before) return map;
  const named = before.spaces.filter((r) => r.name);
  if (before.sha256 !== map.sha256 && named.length)
    throw new Error(`the rooms map holds ${named.length} names given for another version of ${map.schematic} (sha256 ${before.sha256.slice(0, 12)}): move it aside first`);
  const names = new Map(named.map((r) => [r.id, r.name]));
  return { ...map, spaces: map.spaces.map((r) => ({ ...r, name: names.get(r.id) ?? null })) };
}

/**
 * Writes `<name>.rooms.json` beside a schematic (a path, or a name in SIM_HOME/schematics), keeping the
 * names given in it before; one space per line, so a name is easy to give by hand.
 */
export function writeRoomsMap(file: string): { path: string; map: RoomsMap } {
  const schem = existsSync(file) ? resolve(file) : resolve(schematicsDir(), file);
  const { schematic, sha256 } = loadSchematic(schem);
  const path = schem.replace(/\.schem$/, "") + ".rooms.json";
  const before = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) as RoomsMap : undefined;
  const map = keepNames(findRooms(schematic, basename(schem), sha256), before);
  const { spaces, ...head } = map;
  writeFileSync(path, JSON.stringify(head, null, 2).replace(/\n}$/, `,\n  "spaces": [\n${spaces.map((r) => `    ${JSON.stringify(r)}`).join(",\n")}\n  ]\n}\n`));
  return { path, map };
}

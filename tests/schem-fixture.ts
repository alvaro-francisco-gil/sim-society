import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { findRooms } from "../src/world/rooms.js";
import { parseSchematic } from "../src/world/schematic.js";

/** A tiny Sponge schematic written from a block function, for tests: never a downloaded build. */
export function makeSchem(version: 2 | 3, size: { width: number; height: number; length: number }, block: (x: number, y: number, z: number) => string): Buffer {
  const { width: W, height: H, length: L } = size;
  const palette = new Map<string, number>(), data: number[] = [];
  for (let y = 0; y < H; y++) for (let z = 0; z < L; z++) for (let x = 0; x < W; x++) {
    const s = `minecraft:${block(x, y, z)}`;
    let v = palette.get(s) ?? palette.set(s, palette.size).get(s)!;
    while (v >= 0x80) { data.push((v & 0x7f) | 0x80); v >>>= 7; }
    data.push(v);
  }
  const out: Buffer[] = [];
  const name = (s: string) => { const b = Buffer.from(s, "utf8"), n = Buffer.alloc(2); n.writeUInt16BE(b.length); out.push(n, b); };
  const tag = (t: number, n: string) => { out.push(Buffer.from([t])); name(n); };
  const short = (n: string, v: number) => { tag(2, n); const b = Buffer.alloc(2); b.writeInt16BE(v); out.push(b); };
  const int = (n: string, v: number) => { tag(3, n); const b = Buffer.alloc(4); b.writeInt32BE(v); out.push(b); };
  const end = () => out.push(Buffer.from([0]));
  const blocks = (paletteName: string, dataName: string) => {
    tag(10, paletteName);
    for (const [k, v] of palette) int(k, v);
    end();
    tag(7, dataName);
    const n = Buffer.alloc(4); n.writeInt32BE(data.length); out.push(n, Buffer.from(data));
  };
  if (version === 2) {
    tag(10, "Schematic");
    int("Version", 2); int("DataVersion", 3955); short("Width", W); short("Height", H); short("Length", L);
    blocks("Palette", "BlockData");
    end();
  } else {
    tag(10, "");
    tag(10, "Schematic");
    int("Version", 3); int("DataVersion", 3955); short("Width", W); short("Height", H); short("Length", L);
    tag(10, "Blocks"); blocks("Palette", "Data"); end();
    end();
    end();
  }
  return gzipSync(Buffer.concat(out));
}

/**
 * A two-storey stone house on a lawn, 20 by 11 with its ground at layer 1: downstairs a dorm (x 3-7, a
 * bed) and a classroom (x 9-14, two lecterns) split by a wall with a door at x 8, a front door at x 5 on
 * the north wall, a row of stair seats in the classroom's middle; upstairs one hall over both (x 3-14), its
 * floor at layer 5.
 */
export const TWO = { width: 20, height: 11, length: 11 };
export function twoStorey(x: number, y: number, z: number): string {
  const inHouse = x >= 2 && x <= 15 && z >= 2 && z <= 8, edge = x === 2 || x === 15 || z === 2 || z === 8;
  if (y === 0) return "stone";
  if (y === 1) return inHouse ? "stone" : "grass_block[snowy=false]";
  if (!inHouse) return "air";
  if (y === 5 || y === 9) return "stone";
  if (y === 10) return "air";
  if (x === 5 && z === 2 && (y === 2 || y === 3)) return `oak_door[facing=north,half=${y === 2 ? "lower" : "upper"},hinge=left,open=false,powered=false]`;
  if (edge) return "stone";
  if (y <= 4 && x === 8) return z === 5 && y <= 3 ? `oak_door[facing=east,half=${y === 2 ? "lower" : "upper"},hinge=left,open=false,powered=false]` : "stone";
  if (y === 2 && x === 3 && (z === 3 || z === 4)) return `red_bed[facing=south,occupied=false,part=${z === 3 ? "head" : "foot"}]`;
  if (y === 2 && (x === 11 || x === 12) && z === 4) return "lectern[facing=south,has_book=false,powered=false]";
  if (y === 2 && (x === 11 || x === 12) && z === 5) return "oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]";
  return "air";
}

/** The zone two.schem fills, around the placement centre. */
export const TWO_ZONE = { name: "campus", x1: -10, z1: -5, x2: 9, z2: 5 };

/**
 * SIM_HOME set to a new folder holding schematics/two.schem, and a names file beside it naming its
 * spaces dorm-1 (downstairs, the bed), classroom-1 (downstairs, the lecterns) and hall (upstairs).
 * Callers put SIM_HOME back after with restoreSimHome.
 */
export function writeTwoStorey(): { home: string; names: string; sha256: string; cells: Record<string, number> } {
  const home = mkdtempSync(join(tmpdir(), "sim-two-storey-"));
  process.env.SIM_HOME = home;
  mkdirSync(join(home, "schematics"));
  const raw = makeSchem(3, TWO, twoStorey);
  writeFileSync(join(home, "schematics", "two.schem"), raw);
  const sha256 = createHash("sha256").update(raw).digest("hex");
  const cells = Object.fromEntries(findRooms(parseSchematic(raw), "two.schem", sha256).spaces.map((r) => [r.id, r.cells]));
  const names = join(home, "two.names.json");
  writeFileSync(names, JSON.stringify({ schematic: "two.schem", sha256, rooms: { "1-1": { name: "dorm-1", cells: cells["1-1"] }, "1-2": { name: "classroom-1", cells: cells["1-2"] }, "2-1": { name: "hall", cells: cells["2-1"] } } }));
  return { home, names, sha256, cells };
}

/** SIM_HOME as it was before a test changed it; unset stays unset (assigning undefined would set "undefined"). */
export function restoreSimHome(prev: string | undefined): void {
  if (prev === undefined) delete process.env.SIM_HOME; else process.env.SIM_HOME = prev;
}

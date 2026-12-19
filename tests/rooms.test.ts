import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findRooms, keepNames, suggestKind, writeRoomsMap } from "../src/world/rooms.js";
import { parseSchematic } from "../src/world/schematic.js";
import { makeSchem } from "./schem-fixture.js";

/**
 * A stone house 14 by 7, one storey 3 high under a stone roof: a wall at x 6 with a door splits it into
 * a room with a bed (x 1-5) and a room with two lecterns and a row of stair seats (x 7-12).
 */
const SIZE = { width: 14, height: 6, length: 7 };
function house(x: number, y: number, z: number): string {
  if (y === 0 || y === 4) return "stone";
  if (y === 5) return "air";
  if (x === 0 || x === 13 || z === 0 || z === 6) return "stone";
  if (x === 6) return z === 3 && y <= 2 ? `oak_door[facing=east,half=${y === 1 ? "lower" : "upper"},hinge=left,open=false,powered=false]` : "stone";
  if (y !== 1) return "air";
  if (x === 1 && z <= 2) return `red_bed[facing=south,occupied=false,part=${z === 1 ? "head" : "foot"}]`;
  if ((x === 9 || x === 10) && z === 2) return "lectern[facing=south,has_book=false,powered=false]";
  if (z === 4 && x >= 8 && x <= 11) return "oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]";
  return "air";
}

describe("the rooms map", () => {
  const map = findRooms(parseSchematic(makeSchem(2, SIZE, house)), "house.schem", "abc");

  it("finds each indoor space of a level, split at walls and doors, with its size, ceiling, doors and furniture", () => {
    expect(map.levels).toEqual([1]);
    expect(map.spaces.map((r) => [r.id, r.cells, r.kind])).toEqual([["1-1", 23, "dorm"], ["1-2", 28, "classroom"]]);
    const [dorm, classroom] = map.spaces;
    expect(dorm).toMatchObject({ floor: 1, level: 1, ceiling: 3, bounds: { x1: 1, z1: 1, x2: 5, z2: 5 }, doors: [{ x: 6, y: 1, z: 3 }], name: null });
    expect(dorm.tally).toEqual({ beds: 2 });
    // The stair seats stay part of the floor: a row of them does not split the classroom.
    expect(classroom.tally).toEqual({ lecterns: 2, seats: 4 });
    expect(classroom.doors).toEqual([{ x: 6, y: 1, z: 3 }]);
    expect(classroom.furniture).toBe(2);
  });

  it("covers each space's cells exactly with its boxes, from the feet to under the ceiling", () => {
    for (const r of map.spaces) {
      expect(r.boxes.reduce((n, [x1, , z1, x2, , z2]) => n + (x2 - x1 + 1) * (z2 - z1 + 1), 0)).toBe(r.cells);
      for (const [, y1, , , y2] of r.boxes) expect([y1, y2]).toEqual([1, 3]);
    }
  });

  it("suggests a kind from the strongest furniture, else from the shape", () => {
    const box = (w: number, l: number) => ({ x1: 0, z1: 0, x2: w - 1, z2: l - 1 });
    expect(suggestKind({ bookshelves: 12, lecterns: 1 }, box(8, 8))).toBe("library");
    expect(suggestKind({ cooking: 2, tables: 4 }, box(8, 8))).toBe("canteen");
    expect(suggestKind({ cooking: 2 }, box(8, 8))).toBe("room");
    expect(suggestKind({}, box(2, 12))).toBe("corridor");
  });

  it("keeps the names given across a rerun of the same file, and will not put them on another", () => {
    const named = { ...map, spaces: map.spaces.map((r) => (r.id === "1-2" ? { ...r, name: "classroom 1" } : r)) };
    expect(keepNames(map, named).spaces.map((r) => r.name)).toEqual([null, "classroom 1"]);
    expect(() => keepNames({ ...map, sha256: "def" }, named)).toThrow(/1 names given for another version/);
    expect(keepNames({ ...map, sha256: "def" }, map).sha256).toBe("def");
  });

  it("is written beside the schematic, one space per line, names kept on a rerun", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-rooms-")), schem = join(dir, "house.schem");
    writeFileSync(schem, makeSchem(3, SIZE, house));
    const { path } = writeRoomsMap(schem);
    expect(path).toBe(join(dir, "house.rooms.json"));
    const text = readFileSync(path, "utf8");
    expect(text.split("\n").filter((l) => l.trimStart().startsWith('{"id"'))).toHaveLength(2);
    writeFileSync(path, text.replace('"id":"1-1","name":null', '"id":"1-1","name":"dorm 1"'));
    expect(writeRoomsMap(schem).map.spaces[0].name).toBe("dorm 1");
    expect(JSON.parse(readFileSync(path, "utf8")).spaces[0].name).toBe("dorm 1");
  });
});

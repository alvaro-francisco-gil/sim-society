import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { Institution, InstitutionRules } from "../src/sim/institution.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { zoneContains, zoneOf } from "../src/world/beacons.js";
import { describePlace, namedRoomsOf, placeSchematic, roomAt, roomsLine, worldZones } from "../src/world/buildings.js";
import { RoomNames, SCENARIOS_DIR, findRooms, nameSpaces, suggestKind, writeRoomsMap } from "../src/world/rooms.js";
import { parseSchematic } from "../src/world/schematic.js";
import { EVALUATIVE } from "./evaluative.js";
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
    expect(dorm).toMatchObject({ floor: 1, level: 1, ceiling: 3, bounds: { x1: 1, z1: 1, x2: 5, z2: 5 }, doors: [{ x: 6, y: 1, z: 3 }] });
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

  it("is written beside the schematic, one space per line", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-rooms-")), schem = join(dir, "house.schem");
    writeFileSync(schem, makeSchem(3, SIZE, house));
    const { path } = writeRoomsMap(schem);
    expect(path).toBe(join(dir, "house.rooms.json"));
    const text = readFileSync(path, "utf8");
    expect(text.split("\n").filter((l) => l.trimStart().startsWith('{"id"'))).toHaveLength(2);
  });
});

/**
 * A two-storey stone house on a lawn, 20 by 11 with its ground at layer 1: downstairs a dorm (x 3-7, a
 * bed) and a classroom (x 9-14, two lecterns) split by a wall with a door at x 8, a front door at x 5 on
 * the north wall, a row of stair seats in the classroom's middle; upstairs one hall over both (x 3-14), its
 * floor at layer 5.
 */
const TWO = { width: 20, height: 11, length: 11 };
function twoStorey(x: number, y: number, z: number): string {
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

describe("rooms as places", () => {
  const prev = process.env.SIM_HOME;
  let names: string, sha256: string, cells: Record<string, number>;
  const zone = { name: "campus", x1: -10, z1: -5, x2: 9, z2: 5 };
  const spec = () => ({ zone: "campus", schematic: "two.schem", names });
  beforeAll(() => {
    const home = mkdtempSync(join(tmpdir(), "sim-rooms-places-"));
    process.env.SIM_HOME = home;
    mkdirSync(join(home, "schematics"));
    const raw = makeSchem(3, TWO, twoStorey);
    writeFileSync(join(home, "schematics", "two.schem"), raw);
    sha256 = createHash("sha256").update(raw).digest("hex");
    cells = Object.fromEntries(findRooms(parseSchematic(raw), "two.schem", sha256).spaces.map((r) => [r.id, r.cells]));
    names = join(home, "two.names.json");
    writeFileSync(names, JSON.stringify({ schematic: "two.schem", sha256, rooms: { "1-1": { name: "dorm-1", cells: cells["1-1"] }, "1-2": { name: "classroom-1", cells: cells["1-2"] }, "2-1": { name: "hall", cells: cells["2-1"] } } }));
  });
  afterAll(() => { process.env.SIM_HOME = prev; });

  it("names a schematic's spaces from the committed file, with the storey each is on", () => {
    const map = findRooms(parseSchematic(makeSchem(3, TWO, twoStorey)), "two.schem", sha256);
    const given = RoomNames.parse(JSON.parse(readFileSync(names, "utf8")));
    expect(nameSpaces(map, given, 1).map((r) => [r.id, r.name, r.storey, r.kind])).toEqual([["1-1", "dorm-1", 1, "dorm"], ["1-2", "classroom-1", 1, "classroom"], ["2-1", "hall", 2, "room"]]);
    expect(nameSpaces(map, given, 4).map((r) => r.storey)).toEqual([null, null, 1]); // at or below the ground: no storey
    expect(nameSpaces(map, undefined, 1).map((r) => r.name)).toEqual([null, null, null]);
  });

  it("fails closed when the names were given for another file, another space or another map", () => {
    const map = findRooms(parseSchematic(makeSchem(3, TWO, twoStorey)), "two.schem", sha256);
    const given = RoomNames.parse(JSON.parse(readFileSync(names, "utf8")));
    expect(() => nameSpaces({ ...map, sha256: "f".repeat(64) }, given, 1)).toThrow(/given for sha256/);
    expect(() => nameSpaces(map, { ...given, rooms: { "3-1": { name: "attic", cells: 4 } } }, 1)).toThrow(/names space 3-1, which two.schem does not have/);
    expect(() => nameSpaces(map, { ...given, rooms: { "1-1": { name: "dorm-1", cells: 99 } } }, 1)).toThrow(/of 99 cells, and that space has/);
    expect(() => nameSpaces(map, { ...given, rooms: { "1-1": { name: "x", cells: cells["1-1"] }, "1-2": { name: "x", cells: cells["1-2"] } } }, 1)).toThrow(/two spaces are named x/);
    expect(() => RoomNames.parse({ ...given, rooms: { "1-1": { name: "Dorm 1", cells: 1 } } })).toThrow();
  });

  it("places the rooms in world coordinates: the schematic's plus the zone's corner and floorY - ground", () => {
    const b = placeSchematic(spec(), zone, 64);
    const hall = b.rooms.find((r) => r.name === "hall")!;
    expect(hall).toMatchObject({ storey: 2, y: 69, width: 12, length: 5, ceiling: 3, doors: 0 });
    expect(hall.boxes).toEqual([[-7, 69, -2, 4, 71, 2]]);
    expect(roomAt(b, { x: hall.entry.x + 0.5, y: hall.entry.y, z: hall.entry.z + 0.5 })).toBe(hall);
    expect(roomAt(b, { x: 0.5, y: 65, z: 0.5 })?.name).toBe("classroom-1");
    // A walk into the classroom ends beside its seats, not on one.
    const classroom = b.rooms.find((r) => r.name === "classroom-1")!;
    expect(classroom.entry).toEqual({ x: 1, y: 65, z: 1 });
    expect(roomAt(b, { x: 0.5, z: 0.5 })).toBeUndefined(); // no height, no room
    expect(roomsLine(namedRoomsOf([b]).keys())).toBe("classroom-1, dorm-1, hall");
    expect(roomsLine(["dorm-2", "library", "dorm-1", "dorm-3", "dorm-7", "classroom-1", "classroom-3", "hall"])).toBe("classroom-1, classroom-3, dorm-1 to dorm-3, dorm-7, hall, library");
  });

  it("the Place line names the room, its floor, size, ceiling and doors, and counts only who is in it", () => {
    const b = placeSchematic(spec(), zone, 64), above = { x: 0.5, y: 69, z: 0.5 };
    expect(describePlace([b], { x: 0.5, y: 65, z: 0.5 }, [above, { x: 2.5, y: 65, z: 1.5 }]))
      .toBe("You are in classroom 1, on floor 1: 6 by 5 blocks, the ceiling 3 blocks above the floor; 1 door; 1 other is here.");
    expect(describePlace([b], { x: -5.5, y: 65, z: -0.5 }, [above])).toBe("You are in dorm 1, on floor 1: 5 by 5 blocks, the ceiling 3 blocks above the floor; 2 doors; nobody else is here.");
    expect(describePlace([b], above, [{ x: -6.5, y: 69, z: 1.5 }])).toBe("You are in the hall, on floor 2: 12 by 5 blocks, the ceiling 3 blocks above the floor; no doors; 1 other is here.");
    // On the lawn, under the sky; in a doorway, under the roof but in no room.
    expect(describePlace([b], { x: -9.5, y: 65, z: 4.5, ground: "grass_block" }, [])).toBe("You are outdoors within the campus (20 by 11 blocks): the open sky above you; grass block ground; you stand at -10 65 4. Nobody else is within 16 blocks of you.");
    expect(describePlace([b], { x: -1.5, y: 65, z: 0.5 }, [above])).toBe("You are within the campus, between rooms: 20 by 11 blocks, built 9 blocks above the ground. 1 other is within it.");
    const lines = [...b.rooms.map((r) => describePlace([b], { x: r.entry.x + 0.5, y: r.entry.y, z: r.entry.z + 0.5 }, [])), describePlace([b], { x: -9.5, y: 65, z: 4.5 }, [])].join(" ").toLowerCase();
    for (const w of EVALUATIVE) expect(lines).not.toContain(w);
  });

  it("zones of rooms and zones with a height range, in three dimensions", () => {
    const b = placeSchematic(spec(), zone, 64);
    const zones = worldZones([zone, { name: "upstairs", rooms: ["hall"] }, { name: "downstairs", rooms: ["dorm-*", "classroom-*"] }, { name: "low", x1: -10, z1: -5, x2: 9, z2: 5, y1: 1, y2: 3 }],
      { x: 0, z: 0 }, () => 64, [b]);
    const [campus, up, down, low] = zones;
    expect(campus).toEqual(zone);
    expect(low).toMatchObject({ y1: 65, y2: 67 });
    expect(up).toMatchObject({ x1: -7, z1: -2, x2: 4, z2: 2, y1: 69, y2: 71 });
    expect(down.boxes!.length).toBeGreaterThan(1);
    const classroom = { x: 0.5, y: 65, z: 0.5 }, hall = { x: 0.5, y: 69.5, z: 0.5 };
    expect([up, down].map((z) => [zoneContains(z, classroom), zoneContains(z, hall)])).toEqual([[false, true], [true, false]]);
    expect(zoneContains(up, { x: 0.5, z: 0.5 })).toBe(false); // without a height a point is in no room
    expect([zoneContains(low, classroom), zoneContains(low, hall), zoneContains(low, { x: 0.5, z: 0.5 })]).toEqual([true, false, true]);
    expect(zoneOf(zones.slice(1), hall)).toBe("upstairs");
  });

  it("a scenario's zones of rooms must match named rooms, and hold no building", () => {
    const base = { id: "z", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 10, stepsPerAgent: 1 } };
    const buildings = { list: [{ zone: "campus", schematic: "two.schem", names }] };
    expect(() => Scenario.parse({ ...base, zones: [zone, { name: "up", rooms: ["hall"] }], buildings })).not.toThrow();
    expect(() => Scenario.parse({ ...base, zones: [zone, { name: "up", rooms: ["attic-*"] }], buildings })).toThrow(/no named room of the scenario's schematic buildings matches attic-\*/);
    expect(() => Scenario.parse({ ...base, zones: [{ name: "up", rooms: ["hall"] }], buildings: { list: [{ zone: "up", schematic: "two.schem" }] } })).toThrow(/a zone of rooms/);
    expect(() => Scenario.parse({ ...base, zones: [zone, { name: "campus", x1: 0, z1: 0, x2: 1, z2: 1 }] })).toThrow(/two zones share a name/);
    expect(() => Scenario.parse({ ...base, zones: [zone], buildings: { list: [{ ...buildings.list[0], names: join(tmpdir(), "gone.names.json") }] } })).toThrow(/ENOENT/);
  });

  it("an institution closes a room: walking in by name or by its coordinates is refused, the floor below stays open", () => {
    const b = placeSchematic(spec(), zone, 64);
    const zones = worldZones([zone, { name: "upstairs", rooms: ["hall"] }], { x: 0, z: 0 }, () => 64, [b]);
    const inst = Institution.parse({ actions: { "*": ["go_to", "wait"] }, timetable: [{ name: "class", seconds: 10, open: ["campus"] }] });
    const rules = new InstitutionRules(inst, zones, () => {});
    rules.startPeriod(inst.timetable[0]);
    rules.roomEntry = (n) => namedRoomsOf([b]).get(n)?.room.entry;
    expect(rules.check("Ana", { action: "go_to_room", room: "hall" }, () => undefined)?.message).toBe("upstairs is closed now (class); you cannot go in");
    expect(rules.check("Ana", { action: "go_to", x: 0.5, y: 69, z: 0.5 }, () => undefined)?.rule).toBe("zone");
    expect(rules.check("Ana", { action: "go_to", x: 0.5, y: 65, z: 0.5 }, () => undefined)).toBeUndefined();
    expect(rules.check("Ana", { action: "go_to_room", room: "classroom-1" }, () => undefined)).toBeUndefined();
    const lecture = new InstitutionRules(Institution.parse({ actions: { "*": ["say", "wait"] } }), zones, () => {});
    expect(lecture.check("Ana", { action: "go_to_room", room: "classroom-1" }, () => undefined)?.message).toBe("a member may not go_to_room");
  });

  it("in the text twin: agents stand on floors, walk between rooms by name, and read the room they are in", async () => {
    const scenario = Scenario.parse({
      id: "rooms-run", description: "", world: "A house.", agents: [{ name: "Ana", description: "" }, { name: "Bob", description: "" }],
      actions: ["go_to", "wait"],
      zones: [zone, { name: "upstairs", rooms: ["hall"] }],
      buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
      institution: { timetable: [{ name: "class", seconds: 20, open: ["campus"] }, { name: "free", seconds: 20, open: ["campus", "upstairs"] }] },
      budget: { seconds: 40, stepsPerAgent: 12 },
    });
    const plan = ['{"action":"go_to_room","room":"classroom 1"}', '{"action":"go_to_room","room":"hall"}', '{"action":"go_to_room","room":"Attic"}', '{"action":"wait","seconds":15}', '{"action":"wait","seconds":15}', '{"action":"go_to_room","room":"hall"}'];
    const prompts: string[] = [];
    let system = "";
    const ana = new ScriptedBackend("ana", (req, n) => { prompts.push(req.messages.at(-1)!.content); system = req.system; return plan[n] ?? '{"action":"wait","seconds":15}'; });
    const r = await runInText({ scenario, scenarioSha256: "test", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":15}'), agentBackends: { Ana: ana }, label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-rooms-run-")) });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const places = events.filter((e) => e.type === "observation" && e.agent === "Ana").map((e) => (e.observation as { place: string }).place);
    const results = events.filter((e) => e.type === "result" && e.agent === "Ana").map((e) => e.message);
    // Each starts on the floor nearest to where the twin puts it, by the dividing wall: Ana in the dorm, Bob in the classroom.
    expect(places[0]).toBe("You are in dorm 1, on floor 1: 5 by 5 blocks, the ceiling 3 blocks above the floor; 2 doors; nobody else is here.");
    expect(places[1]).toBe("You are in classroom 1, on floor 1: 6 by 5 blocks, the ceiling 3 blocks above the floor; 1 door; 1 other is here.");
    expect(results.slice(0, 3)).toEqual(["you are in classroom 1", "upstairs is closed now (class); you cannot go in", "there is no room called Attic; the rooms: classroom-1, dorm-1, hall"]);
    expect(results[5]).toBe("you are in the hall");
    expect(places[6]).toMatch(/^You are in the hall, on floor 2: 12 by 5 blocks, the ceiling 3 blocks above the floor; no doors; nobody else is here\.$/);
    expect((events.filter((e) => e.type === "observation" && e.agent === "Ana").at(6)!.observation as { position: { y: number } }).position.y).toBe(69);
    expect(prompts[0]).toContain("Rooms: classroom-1, dorm-1, hall");
    expect(system).toContain('{"action":"go_to_room","room":"<name>"}');
    const world = events.find((e) => e.type === "world" && Array.isArray(e.buildings))!.buildings as object[];
    expect(world[0]).toMatchObject({ rooms: 3, named: 3, namesSha256: createHash("sha256").update(readFileSync(names)).digest("hex") });
  });
});

describe("the campus's room names", () => {
  it("parse, and name each space once with a name of its own", () => {
    const given = RoomNames.parse(JSON.parse(readFileSync(join(SCENARIOS_DIR, "rooms", "campus.names.json"), "utf8")));
    const all = Object.values(given.rooms).map((r) => r.name);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual(expect.arrayContaining(["hall", "library", "canteen", "classroom-1", "dorm-1"]));
  });
});

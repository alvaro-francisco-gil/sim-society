import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { helloPolicy } from "../src/llm/scripted.js";
import { Institution, InstitutionRules, timetablePhases } from "../src/sim/institution.js";
import { bellCommand, mergeSigns, setupCommands, signsAlong, trailCommand, parseHolding } from "../src/sim/kit.js";
import type { RunEvent } from "../src/sim/log.js";
import { landmark, tourStops } from "../src/sim/presentation.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import type { PlacedRoom } from "../src/world/buildings.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

const zone = (name: string, x1: number, x2: number) => ({ name, x1, z1: 0, x2, z2: 10, y1: -64, y2: 320 });

describe("the passing bell", () => {
  const inst = () => new InstitutionRules(Institution.parse({
    passing: 20,
    timetable: [
      { name: "class", seconds: 60, room: "classroom-1", open: ["a"] },
      { name: "lunch", seconds: 60, room: "canteen", open: ["b"] },
      { name: "free", seconds: 60 },
    ],
  }), [zone("a", 0, 10), zone("b", 20, 30)], () => {});

  it("opens the next period's zones beside the current ones until the next begins", () => {
    const r = inst(), [cls, lunch, free] = r.inst.timetable;
    r.startPeriod(cls);
    expect(r.zoneRefusal({ x: 25, z: 5 })?.message).toMatch(/^b is closed now/);
    expect(r.bell(lunch, 20)).toBe("The bell rings: lunch starts in 20 seconds, in the canteen.");
    expect(r.zoneRefusal({ x: 25, z: 5 })).toBeUndefined();
    expect(r.zoneRefusal({ x: 5, z: 5 })).toBeUndefined();
    r.startPeriod(lunch);
    expect(r.zoneRefusal({ x: 5, z: 5 })?.message).toMatch(/^a is closed now/);
    r.bell(free, 20); // a period with no zones of its own leaves everything open
    expect(r.zoneRefusal({ x: 5, z: 5 })).toBeUndefined();
  });

  it("gives agents a Timetable line: now, where, what comes next; once the bell rings, what starts where", () => {
    const r = inst(), [cls, lunch] = r.inst.timetable;
    r.startPeriod(cls);
    expect(r.scheduleLine(0, 42_000, lunch)).toBe("now class in classroom 1, 42 s left; next: lunch in the canteen");
    r.bell(lunch, 20);
    expect(r.scheduleLine(0, 18_000, lunch)).toBe("the bell has rung: lunch in the canteen starts in 18 s");
  });

  it("rings for every period but the day's last, and not at all without passing", () => {
    const r = inst();
    const days = { count: 2, dayMinutes: 3, reflection: false, reflectionChars: 800, reflectionPasses: 1, wipeNotebooks: false, keepMemory: false, homes: {}, presentation: false };
    const phases = timetablePhases(r, ["A"], 1000, undefined, days)!;
    expect(phases.map((p) => `${p.name}${p.bell ? "*" : ""}`)).toEqual(["class-1*", "lunch-1*", "free-1", "night-1", "class-2*", "lunch-2*", "free-2"]);
    const quiet = new InstitutionRules(Institution.parse({ timetable: [{ name: "a", seconds: 30 }, { name: "b", seconds: 30 }] }), [], () => {});
    expect(timetablePhases(quiet, ["A"], 60)!.some((p) => p.bell || p.schedule)).toBe(false);
  });

  it("is refused when it would ring before a period begins", () => {
    const s = Scenario.safeParse({ id: "x", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 100, stepsPerAgent: 5 },
      institution: { passing: 30, timetable: [{ name: "a", seconds: 30 }] } });
    expect(s.success).toBe(false);
  });
});

describe("the kit's way signs, trail and bell", () => {
  /** East along z 0 for 8 steps, then south for 8, then up a stair east. */
  const path = [
    ...Array.from({ length: 8 }, (_, i) => ({ x: i, y: 64, z: 0 })),
    ...Array.from({ length: 8 }, (_, i) => ({ x: 7, y: 64, z: i + 1 })),
    ...Array.from({ length: 6 }, (_, i) => ({ x: 8 + i, y: 65 + i, z: 8 })),
    ...Array.from({ length: 6 }, (_, i) => ({ x: 14 + i, y: 70, z: 8 })),
  ];

  it("puts a sign where the way turns and where it starts up a floor, each facing the walker", () => {
    const signs = signsAlong(path, "Library");
    expect(signs.map((s) => s.lines[0])).toEqual(["Library →", "← Library, upstairs"]);
    // Walking east, the first sign faces west (yaw 90) to be read; walking south, the second faces north (180).
    expect(signs.map((s) => s.yaw)).toEqual([90, 180]);
  });

  it("merges the signs of several walks at one spot facing one way", () => {
    const a = signsAlong(path, "Library"), b = signsAlong(path, "Hall");
    const merged = mergeSigns([...a, ...b]);
    expect(merged).toHaveLength(a.length);
    expect(merged[0].lines).toEqual(["Library →", "Hall →"]);
  });

  it("says it to the plugin: signs, travel and tour at setup, the bell, the trail", () => {
    const cmds = setupCommands({ people: ["Me"], travel: "teleport", tour: ["classroom-1", "canteen"],
      places: { rooms: new Map(), buildings: [], homes: {}, signs: [{ at: { x: 1.5, y: 66, z: 2.5 }, yaw: 90, lines: ["Library: turn right", "Hall: turn right"] }] } });
    expect(cmds).toContain("simkit sign 1.5 66 2.5 90 Library: turn right|Hall: turn right");
    expect(cmds).toContain("simkit travel teleport");
    expect(cmds).toContain("simkit tour classroom-1 canteen");
    expect(bellCommand("study", 25, "library")).toBe('simkit bell {"next":"study","seconds":25,"title":"Next: Study","subtitle":"Library in 0:25"}');
    expect(trailCommand("Me", [{ x: 1.5, y: 64, z: -2.2 }, { x: 2, y: 64, z: -3 }])).toBe("simkit trail Me 1,64,-3 2,64,-3");
    expect(parseHolding("holding=Me,You")).toEqual(["Me", "You"]);
    expect(parseHolding("holding=")).toEqual([]);
  });
});

describe("the presentation day's words", () => {
  const room = (name: string, storey: number, y: number, box: [number, number, number, number]): PlacedRoom => ({
    id: name, name, kind: "room", storey, y, width: 1, length: 1, ceiling: 3, doorways: 1,
    boxes: [[box[0], y, box[1], box[2], y + 2, box[3]]], entry: { x: box[0], y, z: box[1] }, doorCells: [],
  });
  const hall = room("hall", 2, 70, [0, 0, 20, 20]), library = room("library", 3, 80, [0, 0, 20, 20]);
  const classroom = room("classroom-1", 1, 64, [0, 30, 10, 40]), canteen = room("canteen", 1, 64, [0, 45, 10, 55]);

  it("names a room's floor and the room under it, else the nearest on its floor", () => {
    expect(landmark(library, [hall, library, classroom, canteen])).toBe("floor 3, above the hall");
    expect(landmark(canteen, [hall, library, classroom, canteen])).toBe("floor 1, next to classroom 1");
    expect(landmark(hall, [hall])).toBe("floor 2");
  });

  it("tours the timetable's rooms in the order a day first uses them", () => {
    expect(tourStops(Institution.parse({ timetable: [
      { name: "class", seconds: 9, room: "classroom-1" }, { name: "lunch", seconds: 9, room: "canteen" },
      { name: "free", seconds: 9 }, { name: "class-2", seconds: 9, room: "classroom-1" },
    ] }).timetable)).toEqual([{ room: "classroom-1", periods: ["class", "class-2"] }, { room: "canteen", periods: ["lunch"] }]);
  });

  it("then shows the rooms a period offers to choose from, with what each offers, unless a period is held there", () => {
    expect(tourStops(Institution.parse({ timetable: [
      { name: "class", seconds: 9, room: "classroom-1" },
      { name: "free", seconds: 9, places: { library: "a shelf of recipes", "classroom-1": "the board" } },
    ] }).timetable)).toEqual([{ room: "classroom-1", periods: ["class"] }, { room: "library", periods: [], offers: "a shelf of recipes, for free" }]);
  });
});

describe("a campus day in the text twin, with the bell, the presentation day and travel", () => {
  const prev = process.env.SIM_HOME;
  let names: string;
  beforeAll(() => { ({ names } = writeTwoStorey()); });
  afterAll(() => restoreSimHome(prev));

  const scenario = (extra: Record<string, unknown> = {}) => Scenario.parse({
    id: "wayfinding", description: "", world: "A house.", agents: [{ name: "Tea", description: "" }, { name: "Ana", description: "" }],
    actions: ["say", "go_to", "note", "wait"],
    zones: [TWO_ZONE, { name: "downstairs", rooms: ["classroom-1"] }, { name: "upstairs", rooms: ["hall"] }],
    buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
    days: { count: 1, dayMinutes: 1, reflection: false, homes: { Tea: "dorm-1", Ana: "dorm-1" }, presentation: true },
    institution: {
      roles: { assigned: { Tea: "teacher" }, default: "student" }, passing: 10,
      timetable: [
        { name: "class", seconds: 30, room: "classroom-1", open: ["campus", "downstairs"], brief: { "*": "Go to classroom-1 and listen." } },
        { name: "assembly", seconds: 30, room: "hall", open: ["campus", "upstairs"], brief: { "*": "Go to the hall." } },
      ],
    },
    budget: { seconds: 180, stepsPerAgent: 200 },
    ...extra,
  });
  const run = async (s: Scenario) => {
    const r = await runInText({ scenario: s, scenarioSha256: "test", backend: helloPolicy(), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-wayfinding-")) });
    return readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)) as RunEvent[];
  };

  it("tours the rooms, writes each in every notebook, sleeps, then rings the bell before the hall", async () => {
    const events = await run(scenario());
    expect(events.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["tour-classroom-1", "tour-hall", "night-0", "class-1", "assembly-1"]);
    expect(events.filter((e) => e.type === "tour" && e.kind === "here").map((e) => e.text)).toEqual([
      "This is classroom 1: floor 1, next to dorm 1. Class is held here.",
      "This is the hall: floor 2, above classroom 1. Assembly is held here.",
    ]);
    expect(events.filter((e) => e.type === "note" && e.agent === "Ana").map((e) => e.text)).toEqual([
      "Presentation day: classroom 1 is on floor 1, next to dorm 1; class is held here.",
      "Presentation day: the hall is on floor 2, above classroom 1; assembly is held here.",
    ]);
    const bell = events.find((e) => e.type === "institution" && e.kind === "bell")!;
    const assembly = events.find((e) => e.type === "phase" && e.name === "assembly-1")!;
    expect(bell.next).toBe("assembly");
    expect(assembly.t - bell.t).toBeGreaterThanOrEqual(9_000);
    expect(assembly.t - bell.t).toBeLessThanOrEqual(10_500);
    const seen = events.filter((e) => e.type === "observation" && e.agent === "Ana" && e.t > bell.t && e.t < assembly.t);
    expect(seen.length).toBeGreaterThan(0);
    expect((seen[0].observation as { schedule: string }).schedule).toMatch(/^the bell has rung: assembly in the hall starts in \d+ s$/);
  });

  it("with travel by teleport, moves a body into the room at once", async () => {
    const events = await run(scenario({ travel: "teleport", days: { count: 1, dayMinutes: 1, reflection: false, homes: { Tea: "dorm-1", Ana: "dorm-1" } }, budget: { seconds: 60, stepsPerAgent: 200 } }));
    const walks = events.filter((e) => e.type === "result" && /^you are in/.test(String(e.message))).map((e) => e.message);
    expect(walks).toContain("you are in classroom 1: you were moved there at once");
    expect(walks).toContain("you are in the hall: you were moved there at once");
  });
});

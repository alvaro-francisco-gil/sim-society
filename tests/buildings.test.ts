import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { loadScenario, Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { analyzeBuildings } from "../src/analysis/buildings.js";
import { renderObservation } from "../src/agent/observation.js";
import { EVALUATIVE } from "./evaluative.js";
import { landLoaded } from "../src/world/minecraft/buildings.js";
import {
  Cell, FILL_LIMIT, ParametricBuilding, describePlace, fillCommands, mergeCells, placeAll, placeBuilding, planBoxes, planZones, plannedCells, zoneFence,
} from "../src/world/buildings.js";

const hall = placeBuilding(ParametricBuilding.parse({ zone: "hall", height: 24, floor: "stone", walls: "quartz_block", windows: 4, columns: { every: 8 }, door: { side: "south", width: 3 } }),
  { name: "hall", x1: -20, z1: -15, x2: 19, z2: 14 }, 64);
const shed = placeBuilding(ParametricBuilding.parse({ zone: "shed", height: 3, floor: "oak_planks", walls: "oak_planks" }), { name: "shed", x1: 30, z1: -3, x2: 36, z2: 3 }, 64);
/** The most a condition's Place line may differ from the three conditions' mean length. */
const PLACE_LENGTH_TOLERANCE = 0.1;
const at = (b: typeof hall, x: number, y: number, z: number) => plannedCells(planBoxes(b)).get(`${x},${y},${z}`)?.block;

describe("a parametric building", () => {
  it("has walls on the zone's edge, a hollow room, a roof, a door and windows", () => {
    expect(at(hall, -20, 70, 0)).toBe("quartz_block");
    expect(at(hall, 0, 70, 0)).toBe("air");
    expect(at(hall, 0, 64 + 24, 0)).toBe("air");
    expect(at(hall, 0, 64 + 25, 0)).toBe("quartz_block");
    expect(at(hall, 0, 64, 0)).toBe("stone");
    // The door: three wide at the south wall's middle, three high; a step of floor outside it.
    expect(hall.door).toMatchObject({ side: "south", x: -1, y: 65, z: 14 });
    for (const x of [-2, -1, 0]) expect(at(hall, x, 65, 14)).toBe("air");
    expect(at(hall, 1, 65, 14)).toBe("quartz_block");
    expect(at(hall, -1, 68, 14)).toBe("quartz_block");
    expect(at(hall, -1, 64, 16)).toBe("stone");
    // Windows every 4 blocks along the north wall, at eye level; columns every 8 inside.
    expect(at(hall, -16, 66, -15)).toBe("glass");
    expect(at(hall, -15, 66, -15)).toBe("quartz_block");
    expect(at(hall, -12, 70, -7)).toBe("stone_bricks");
  });

  it("the same spec has the same hash anywhere", () => {
    const moved = placeBuilding(hall.spec, { name: "hall", x1: 100, z1: 100, x2: 139, z2: 129 }, 70);
    expect(moved.sha256).toBe(hall.sha256);
    expect(placeBuilding({ ...hall.spec, height: 3 }, { name: "hall", x1: 0, z1: 0, x2: 39, z2: 29 }, 64).sha256).not.toBe(hall.sha256);
  });

  it("splits fills over the command's limit, covering the box exactly once", () => {
    const box = { x1: 0, y1: 0, z1: 0, x2: 199, y2: 9, z2: 199, block: "stone" };
    const cmds = fillCommands(box);
    let n = 0;
    for (const c of cmds) {
      const [x1, y1, z1, x2, y2, z2] = c.split(" ").slice(1, 7).map(Number);
      const v = (x2 - x1 + 1) * (y2 - y1 + 1) * (z2 - z1 + 1);
      expect(v).toBeLessThanOrEqual(FILL_LIMIT);
      n += v;
    }
    expect(n).toBe(200 * 10 * 200);
  });

  it("merges cells into boxes that set exactly those cells", () => {
    const cells: Cell[] = [];
    for (let x = 0; x < 6; x++) for (let y = 0; y < 4; y++) for (let z = 0; z < 5; z++)
      cells.push({ x, y, z, block: y === 0 ? "dirt" : (x + z) % 3 === 0 ? "short_grass" : "air" });
    const boxes = mergeCells(cells);
    expect(boxes.length).toBeLessThan(cells.length / 3);
    const back = plannedCells(boxes);
    expect(back.size).toBe(cells.length);
    for (const c of cells) expect(back.get(`${c.x},${c.y},${c.z}`)?.block).toBe(c.block);
  });
});

describe("a zone's fence (markers only)", () => {
  it("puts a post on every other edge cell, on the ground under it, and a two-high corner in the zone's colour", () => {
    const zone = { name: "yard", x1: 0, z1: 0, x2: 6, z2: 4 };
    const cells = plannedCells(zoneFence(zone, "lime_wool", (x) => 63 + (x > 3 ? 1 : 0)));
    for (const [x, z] of [[0, 0], [6, 0], [6, 4], [0, 4]]) {
      const y = x > 3 ? 65 : 64;
      expect([cells.get(`${x},${y},${z}`)?.block, cells.get(`${x},${y + 1},${z}`)?.block]).toEqual(["lime_wool", "lime_wool"]);
    }
    expect(cells.get("2,64,0")?.block).toBe("oak_fence");
    expect(cells.get("6,65,2")?.block).toBe("oak_fence");
    expect(cells.has("1,64,0") || cells.has("6,65,1")).toBe(false); // gaps anyone walks through
    expect([...cells.values()].every((c) => c.x === 0 || c.x === 6 || c.z === 0 || c.z === 4)).toBe(true); // nothing inside
  });
});

describe("the land under a building", () => {
  const box = [{ x1: -40, y1: 60, z1: -3, x2: 5, y2: 70, z2: 20, block: "stone" }];
  it("is waited for until every chunk of it is here, and not for ever", async () => {
    const asked = new Set<string>();
    let far = 0;
    const bot = { blockAt: (v: { x: number; z: number }) => { asked.add(`${v.x >> 4} ${v.z >> 4}`); return v.x < -32 && far++ < 2 ? null : {}; } };
    await landLoaded(box, bot as never);
    expect(far).toBeGreaterThan(2);
    expect(asked.size).toBe(4 * 3);
    await landLoaded(box, { blockAt: () => null } as never, 300);
  });
});

describe("the Place line", () => {
  it("inside: sizes, ceiling, materials, door and who else is inside, in physical words", () => {
    const line = describePlace([hall, shed], { x: 0.5, z: 0.5 }, [{ x: 3, z: 3 }, { x: 5, z: -5 }, { x: 33, z: 0 }]);
    expect(line).toBe("You are inside the hall: 40 by 30 blocks, the ceiling 24 blocks above the floor; stone floor, quartz block walls, glass windows, stone bricks columns; the door is on the south side, at -1 65 14. 2 others are inside.");
    expect(describePlace([shed], { x: 33.5, z: 0.5 }, [])).toBe("You are inside the shed: 7 by 7 blocks, the ceiling 3 blocks above the floor; oak planks floor, oak planks walls, no windows, no columns; the door is on the south side, at 33 65 3. Nobody else is inside.");
  });

  it("outdoors: each building's size, direction, distance and door, nearest first", () => {
    const line = describePlace([hall, shed], { x: 45, y: 65, z: 0, ground: "grass_block" }, [{ x: 33, z: 0 }, { x: 70, z: 0 }]);
    expect(line).toBe("You are outdoors: the open sky above you; grass block ground, no walls, no windows, no columns; you stand at 45 65 0. 1 other is within 16 blocks of you. The shed (7 by 7 blocks, the ceiling 3 blocks above its floor) is 8 blocks to the west; the door is on the south side, at 33 65 3; 1 person is inside. The hall (40 by 30 blocks, the ceiling 24 blocks above its floor) is 25 blocks to the west; the door is on the south side, at -1 65 14; 0 people are inside.");
    expect(describePlace([], { x: 0, z: 0 }, [])).toBe("You are outdoors: no building within 64 blocks of you, the open sky above you; the ground, no walls, no windows, no columns. Nobody else is within 16 blocks of you.");
  });

  it("is the prompt's line after the position", () => {
    const text = renderObservation({ t: 0, position: { x: 0, y: 65, z: 0 }, place: "You are outdoors.", health: 20, food: 20, timeOfDay: 6000, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [] });
    expect(text.split("\n")[1]).toBe("Place: You are outdoors.");
  });

  it("never uses evaluative words", () => {
    const lines = [describePlace([hall], { x: 0, z: 0 }, []), describePlace([hall], { x: 60, z: 0 }, [])].join(" ").toLowerCase();
    for (const w of EVALUATIVE) expect(lines).not.toContain(w);
  });

  it("is about the same length in the field, the shed and the hall, and as plain in each", () => {
    // Where each example scenario puts its agents: four near the centre, on grass when outdoors.
    const me = { x: 0.5, y: 65, z: 0.5, ground: "grass_block" }, others = [{ x: 1.5, z: 1.5 }, { x: -0.5, z: 1.5 }, { x: 1.5, z: -0.5 }];
    const lines = ["field", "shed", "hall"].map((id) => {
      const { scenario } = loadScenario(`scenarios/place-${id}.json`);
      return describePlace(placeAll(scenario.buildings, planZones(scenario.zones, { x: 0, z: 0 }), () => 64), me, others);
    });
    expect(lines[0]).toMatch(/^You are outdoors/);
    expect(lines[1]).toMatch(/^You are inside the building: 7 by 7/);
    expect(lines[2]).toMatch(/^You are inside the building: 40 by 30/);
    const mean = lines.reduce((n, l) => n + l.length, 0) / lines.length;
    for (const l of lines) expect(Math.abs(l.length - mean) / mean, l).toBeLessThanOrEqual(PLACE_LENGTH_TOLERANCE);
    for (const w of EVALUATIVE) expect(lines.join(" ").toLowerCase()).not.toContain(w);
  });
});

describe("buildings in a scenario", () => {
  it("must stand on a zone big enough for walls, a room and the door", () => {
    const base = { id: "b", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 10, stepsPerAgent: 1 } };
    expect(() => Scenario.parse({ ...base, buildings: { list: [{ zone: "nowhere", height: 3 }] } })).toThrow(/not a zone/);
    expect(() => Scenario.parse({ ...base, zones: [{ name: "tiny", x1: 0, z1: 0, x2: 1, z2: 5 }], buildings: { list: [{ zone: "tiny", height: 3 }] } })).toThrow(/at least 3 by 3/);
    expect(() => Scenario.parse({ ...base, zones: [{ name: "s", x1: 0, z1: 0, x2: 4, z2: 4 }], buildings: { list: [{ zone: "s", height: 3, door: { width: 4 } }] } })).toThrow(/does not fit/);
  });

  it("the example scenarios differ only in zones and buildings; the control only in describing nothing", () => {
    const strip = (id: string) => {
      const s = JSON.parse(readFileSync(`scenarios/place-${id}.json`, "utf8"));
      delete s.id; delete s.description; delete s.zones; delete s.buildings;
      return s;
    };
    expect(strip("shed")).toEqual(strip("field"));
    expect(strip("hall")).toEqual(strip("field"));
    expect(strip("none")).toEqual(strip("field"));
    expect(JSON.parse(readFileSync("scenarios/place-none.json", "utf8")).buildings).toEqual({ describe: false, list: [] });
  });

  it("in the text twin: every observation carries the Place line, the log the building and analysis the time inside", async () => {
    const { scenario } = loadScenario("scenarios/place-hall.json", ["budget.seconds=20"]);
    const backend = new ScriptedBackend("walker", (req) => req.system.includes("You are Ana,") ? '{"action":"go_to","x":0,"y":65,"z":40}' : '{"action":"wait","seconds":5}');
    const r = await runInText({ scenario, scenarioSha256: "test", backend, label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-buildings-")) });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const places = events.filter((e) => e.type === "observation").map((e) => (e.observation as { place?: string }).place);
    expect(places.every((p) => typeof p === "string")).toBe(true);
    expect(places[0]).toMatch(/^You are inside the building: 40 by 30 blocks, the ceiling 24 blocks above the floor; stone floor, quartz block walls/);
    expect(places.some((p) => /^You are outdoors.*The building \(40 by 30 blocks.*is 25 blocks to the north/.test(p!))).toBe(true);
    const world = events.find((e) => e.type === "world" && Array.isArray(e.buildings))!;
    expect((world.buildings as { built: boolean; sha256: string }[])[0]).toMatchObject({ built: false, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const manifest = JSON.parse(readFileSync(join(r.dir, "manifest.json"), "utf8"));
    expect(manifest.world.buildings).toHaveLength(1);
    const a = analyzeBuildings(events)!;
    expect(a.seconds.Bruno.building).toBeGreaterThan(15);
    expect(a.seconds.Ana.outdoors).toBeGreaterThan(5);
  });

  it("describe off: no Place line, the building still logged", async () => {
    const { scenario } = loadScenario("scenarios/place-shed.json", ["budget.seconds=10", "buildings.describe=false"]);
    const r = await runInText({ scenario, scenarioSha256: "test", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":5}'), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-buildings-")) });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(events.filter((e) => e.type === "observation").some((e) => "place" in (e.observation as object))).toBe(false);
    expect(events.some((e) => e.type === "world" && Array.isArray(e.buildings))).toBe(true);
  });
});

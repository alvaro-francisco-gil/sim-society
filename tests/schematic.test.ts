import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { loadScenario, Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { describePlace, groundLevel, placeSchematic, planBoxes, plannedCells, standingSpot } from "../src/world/buildings.js";
import { forServer } from "../src/world/minecraft/buildings.js";
import { parseSchematic } from "../src/world/schematic.js";
import { makeSchem } from "./schem-fixture.js";

/** A 7 by 5 plot two layers deep, its ground at layer 1, with a 5 by 3 plank house on it: door, torch, roof. */
const SIZE = { width: 7, height: 6, length: 5 };
function house(x: number, y: number, z: number): string {
  if (y === 0) return "stone";
  const inHouse = x >= 1 && x <= 5 && z >= 1 && z <= 3, edge = x === 1 || x === 5 || z === 1 || z === 3;
  if (y === 1) return inHouse ? "oak_planks" : "grass_block[snowy=false]";
  if (!inHouse) return x === 0 && z === 0 && y === 2 ? "grass" : x === 6 && z === 4 ? "structure_void" : "air";
  if (y === 5) return "oak_planks";
  if (x === 3 && z === 1 && y <= 3) return `oak_door[facing=north,half=${y === 2 ? "lower" : "upper"},hinge=left,open=false,powered=false]`;
  if (x === 2 && z === 2 && y === 3) return "wall_torch[facing=south]";
  return edge ? "oak_planks" : "air";
}

const prev = process.env.SIM_HOME;
let home: string;
beforeAll(() => {
  home = mkdtempSync(join(tmpdir(), "sim-schem-"));
  process.env.SIM_HOME = home;
  mkdirSync(join(home, "schematics"));
  writeFileSync(join(home, "schematics", "house.schem"), makeSchem(3, SIZE, house));
});
afterAll(() => { process.env.SIM_HOME = prev; });

describe("a Sponge schematic", () => {
  it("reads versions 2 and 3 alike, cells at x + z * width + y * width * length, states kept", () => {
    const v2 = parseSchematic(makeSchem(2, SIZE, house)), v3 = parseSchematic(makeSchem(3, SIZE, house));
    expect(v2).toEqual(v3);
    expect([v2.width, v2.height, v2.length]).toEqual([7, 6, 5]);
    const at = (x: number, y: number, z: number) => v2.palette[v2.blocks[x + z * 7 + y * 35]];
    expect(at(3, 2, 1)).toBe("oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]");
    expect(at(2, 3, 2)).toBe("wall_torch[facing=south]");
    expect(at(0, 1, 4)).toBe("grass_block[snowy=false]");
  });

  it("decodes palette indices of more than one varint byte", () => {
    const inst = ["harp", "bass", "bell", "flute", "chime", "guitar", "pling", "bit", "banjo", "basedrum"];
    const state = (x: number) => `note_block[instrument=${inst[Math.floor(x / 25)]},note=${x % 25},powered=false]`;
    const s = parseSchematic(makeSchem(2, { width: 250, height: 1, length: 1 }, state));
    expect(s.palette.length).toBe(250);
    for (const x of [0, 127, 128, 249]) expect(s.palette[s.blocks[x]]).toBe(state(x));
  });

  it("stands on its own ground: its corner at the zone's, its ground layer at the floor", () => {
    const p = placeSchematic({ zone: "plot", schematic: "house.schem" }, { name: "plot", x1: 10, z1: 20, x2: 16, z2: 24 }, 64);
    expect(p.ground).toBe(1);
    expect(p.sha256).toBe(createHash("sha256").update(readFileSync(join(home, "schematics", "house.schem"))).digest("hex"));
    const cells = plannedCells(planBoxes(p));
    expect(cells.get("10,64,20")?.block).toBe("grass_block[snowy=false]");
    expect(cells.get("10,63,20")?.block).toBe("stone");
    expect(cells.get("13,65,21")?.block).toBe("oak_door[facing=north,half=lower,hinge=left,open=false,powered=false]");
    expect(cells.get("12,66,22")?.block).toBe("wall_torch[facing=south]");
    expect(cells.has("16,65,24")).toBe(false); // a structure void leaves the world as it is
    expect(cells.size).toBe(7 * 6 * 5 - 4);
    // What hangs on a neighbour goes up after everything that stands on its own.
    const order = planBoxes(p).map((b) => b.block);
    const lastSteady = Math.max(...order.map((b, i) => (/door|torch/.test(b) ? -1 : i)));
    expect(order.findIndex((b) => /door|torch/.test(b))).toBeGreaterThan(lastSteady);
    expect(groundLevel(p.schematic)).toBe(1);
  });

  it("puts an agent on the footprint in the nearest cell it can stand in", () => {
    const p = placeSchematic({ zone: "plot", schematic: "house.schem" }, { name: "plot", x1: 10, z1: 20, x2: 16, z2: 24 }, 64);
    expect(standingSpot(p, { x: 13.5, z: 22.5 })).toEqual({ x: 13, y: 65, z: 22 }); // in the house, on its floor
    expect(standingSpot(p, { x: 10.2, z: 22.5 })).toEqual({ x: 10, y: 65, z: 22 }); // beside it, on the grass
  });

  it("as a server version takes it: an unknown id becomes air, an unknown state is dropped, both counted; states in alphabetical order", () => {
    const s = parseSchematic(makeSchem(2, { width: 3, height: 1, length: 1 }, (x) => ["grass", "oak_log[axis=y,colour=red]", "stone"][x]));
    const { schematic, dropped } = forServer(s, "1.21.1");
    expect(schematic.palette).toEqual(["air", "oak_log[axis=y]", "stone"]);
    expect(forServer(parseSchematic(makeSchem(2, { width: 1, height: 1, length: 1 }, () => "oak_slab[waterlogged=false,type=top]")), "1.21.1").schematic.palette).toEqual(["oak_slab[type=top,waterlogged=false]"]);
    expect(dropped).toEqual({ grass: 1, "oak_log[axis=y,colour=red]": 1 });
  });
});

describe("a schematic building in a scenario", () => {
  const base = { id: "b", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 10, stepsPerAgent: 1 } };

  it("must fit its zone exactly and exist in SIM_HOME/schematics", () => {
    const zone = (x2: number, z2: number) => [{ name: "plot", x1: 0, z1: 0, x2, z2 }];
    expect(() => Scenario.parse({ ...base, zones: zone(6, 4), buildings: { list: [{ zone: "plot", schematic: "house.schem" }] } })).not.toThrow();
    expect(() => Scenario.parse({ ...base, zones: zone(6, 5), buildings: { list: [{ zone: "plot", schematic: "house.schem" }] } })).toThrow(/7 by 5 blocks \(x by z\), the zone 7 by 6/);
    expect(() => Scenario.parse({ ...base, zones: zone(6, 4), buildings: { list: [{ zone: "plot", schematic: "gone.schem" }] } })).toThrow(/gone\.schem: ENOENT/);
    expect(() => Scenario.parse({ ...base, zones: zone(6, 4), buildings: { list: [{ zone: "plot", schematic: "house.schem", height: 3 }] } })).toThrow();
  });

  it("is described, not built, in the text twin, the file's sha256 in the log and the manifest", async () => {
    const { scenario: hall } = loadScenario("scenarios/place-hall.json", ["budget.seconds=10"]);
    const scenario = Scenario.parse({ ...hall, zones: [{ name: "plot", x1: -3, z1: -3, x2: 3, z2: 1 }], buildings: { list: [{ zone: "plot", schematic: "house.schem" }] } });
    const r = await runInText({ scenario, scenarioSha256: "test", backend: new ScriptedBackend("w", () => '{"action":"wait","seconds":5}'), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-schem-run-")) });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const place = (events.find((e) => e.type === "observation")!.observation as { place: string }).place;
    // Its house is too small to hold a room (src/world/rooms.ts), and the agents stand on its lawn.
    expect(place).toBe("You are outdoors within the plot (7 by 5 blocks): the open sky above you; grass block ground; you stand at -3 65 -3. 3 others are within 16 blocks of you.");
    const sha = createHash("sha256").update(readFileSync(join(home, "schematics", "house.schem"))).digest("hex");
    expect((events.find((e) => e.type === "world" && Array.isArray(e.buildings))!.buildings as object[])[0]).toMatchObject({ sha256: sha, built: false, ground: 1, size: { width: 7, height: 6, length: 5 } });
    expect(JSON.parse(readFileSync(join(r.dir, "manifest.json"), "utf8")).world.buildings[0].sha256).toBe(sha);
    expect(describePlace([placeSchematic({ zone: "plot", schematic: "house.schem" }, { name: "plot", x1: -3, z1: -3, x2: 3, z2: 1 }, 64)], { x: 0, z: 30 }, []))
      .toMatch(/The plot \(7 by 5 blocks, built 4 blocks above the ground\) is 28 blocks to the north; 0 people are within it\.$/);
  });
});

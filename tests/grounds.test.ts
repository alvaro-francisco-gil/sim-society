import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { VirtualClock } from "../src/sim/clock.js";
import { groundsCommands } from "../src/sim/kit.js";
import { Scenario } from "../src/sim/scenario.js";
import { blocksFor, dropOf, fieldGuide, gatherable, gatherWords, groundsProblems, inBuilding, patchBoxes, placeGrounds } from "../src/world/grounds.js";
import { TextWorld } from "../src/world/text/world.js";

const CAMPUS = JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/campus-life.json"), "utf8"));

describe("the grounds' patches", () => {
  const [wood, quarry, pond] = placeGrounds(CAMPUS.grounds, { x: 100, z: -40 }, () => 64);

  it("holds what the campus quests are made of, outside the campus", () => {
    const count = (p: typeof wood) => gatherable(p).reduce<Record<string, number>>((m, c) => ({ ...m, [c.block]: (m[c.block] ?? 0) + 1 }), {});
    expect(count(wood)).toEqual({ oak_log: 32 });
    expect(count(quarry)).toEqual({ stone: 74, iron_ore: 12, coal_ore: 6, redstone_ore: 4 });
    expect(count(pond)).toEqual({ sand: 16, sugar_cane: 30 });
    expect([wood.cx, wood.cz, quarry.cx, quarry.cz]).toEqual([162, -40, 100, -102]);
    expect(groundsProblems(CAMPUS.grounds, CAMPUS.zones)).toEqual([]);
    expect(groundsProblems([{ ...CAMPUS.grounds[0], x: 40 }], CAMPUS.zones)).toEqual(["the wood lies on zone campus: the grounds are outside it"]);
    expect(() => Scenario.parse(CAMPUS)).not.toThrow();
  });

  it("builds a pond's water before the cane on its banks, and its blocks give the items a quest names", () => {
    const blocks = patchBoxes(pond).map((b) => b.block);
    expect(blocks.indexOf("water")).toBeLessThan(blocks.indexOf("sugar_cane"));
    expect(blocksFor("cobblestone")).toEqual(["stone"]);
    expect(blocksFor("raw_iron")).toEqual(["iron_ore"]);
    expect(blocksFor("oak_log")).toEqual(["oak_log"]);
    expect(dropOf("coal_ore")).toBe("coal");
    expect(gatherWords("cobblestone", [wood, quarry])).toBe("mine stone in the quarry");
    expect(gatherWords("sugar_cane", [wood, quarry])).toBeUndefined();
    expect(fieldGuide([pond])).toBe("the pond, west of the campus around x 40 z -40: sugar_cane, sand");
  });

  it("knows a building's footprint, walls and edges included", () => {
    const campus = { x1: -48, z1: -49, x2: 48, z2: 49 };
    expect(inBuilding([campus], { x: 48.7, z: 0 })).toBe(true);
    expect(inBuilding([campus], { x: 49, z: 0 })).toBe(false);
    expect(inBuilding([campus], { x: -48.5, z: 0 })).toBe(false);
  });

  it("tells the kit plugin where nothing breaks and what breaks by hand", () => {
    expect(groundsCommands([{ x1: -48, z1: -49, x2: 48, z2: 49 }])).toEqual([
      "simkit grounds off", "simkit grounds building -48 -49 48 49",
      "simkit grounds drop oak_log oak_log", "simkit grounds drop stone cobblestone", "simkit grounds drop coal_ore coal",
      "simkit grounds drop iron_ore raw_iron", "simkit grounds drop redstone_ore redstone", "simkit grounds drop sugar_cane sugar_cane",
      "simkit grounds drop sand sand", "simkit grounds on",
    ]);
  });
});

describe("gathering in the text twin", () => {
  it("collects the nearest blocks that give the item, which are then gone, and says what was broken where", async () => {
    const clock = new VirtualClock(0, 0), w = new TextWorld(clock, 0);
    const [, quarry] = placeGrounds(CAMPUS.grounds, { x: 0, z: 0 }, () => 64);
    w.deposits = gatherable(quarry);
    const ana = w.addBody("Ana", { x: 0, z: -50 }), far = w.addBody("Far", { x: 0, z: 40 });
    const run = async (b: typeof ana, a: object) => { clock.enter(); try { return await b.execute(a as never, 60_000); } finally { clock.leave(); } };
    expect(ana.observe().nearbyBlocks).toMatchObject({ stone: expect.any(Number), iron_ore: expect.any(Number) });
    const r = await run(ana, { action: "collect", block: "raw_iron", count: 3 });
    expect(r).toMatchObject({ ok: true, message: "you collected 3 raw_iron" });
    expect(r.gathered).toHaveLength(3);
    expect(r.gathered!.every((c) => c.block === "iron_ore")).toBe(true);
    expect(ana.count("raw_iron")).toBe(3);
    expect(gatherable(quarry).filter((c) => c.block === "iron_ore").length - w.deposits.filter((c) => c.block === "iron_ore").length).toBe(3);
    expect((await run(ana, { action: "collect", block: "cobblestone", count: 2 })).message).toBe("you collected 2 cobblestone");
    expect((await run(far, { action: "collect", block: "coal", count: 1 })).message).toBe("no coal within 32 blocks");
  });
});

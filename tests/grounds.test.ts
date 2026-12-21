import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { helloPolicy } from "../src/llm/scripted.js";
import { VirtualClock } from "../src/sim/clock.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { groundsCommands } from "../src/sim/kit.js";
import { NOTHING_NEAR, blocksFor, dropOf, fieldGuide, gatherable, gatherWords, groundsProblems, inBuilding, nothingNear, groundsBoxes, padFor, patchBoxes, placeGrounds, playerInCommand, refillCells, refillCommand, refillMinecraft } from "../src/world/grounds.js";
import { TextWorld } from "../src/world/text/world.js";

const CAMPUS = JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/campus-life.json"), "utf8"));

describe("the grounds' patches", () => {
  const [wood, quarry, pond] = placeGrounds(CAMPUS.grounds, { x: 100, z: -40 }, () => 64);

  it("holds what the campus quests are made of, outside the campus", () => {
    const count = (p: typeof wood) => gatherable(p).reduce<Record<string, number>>((m, c) => ({ ...m, [c.block]: (m[c.block] ?? 0) + 1 }), {});
    expect(count(wood)).toEqual({ oak_log: 64 });
    expect(count(quarry)).toEqual({ stone: 74, iron_ore: 12, coal_ore: 6, redstone_ore: 4 });
    expect(count(pond)).toEqual({ sand: 16, sugar_cane: 30 });
    expect([wood.cx, wood.cz, quarry.cx, quarry.cz]).toEqual([88, -100, 106, -95]);
    expect(groundsProblems(CAMPUS.grounds, CAMPUS.zones)).toEqual([]);
    expect(groundsProblems([{ ...CAMPUS.grounds[0], z: -50 }], CAMPUS.zones)).toEqual(["the wood lies on zone campus: the grounds are outside it"]);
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
    expect(fieldGuide([pond])).toBe("the pond, north of the main building, west of the wood around x 70 z -94: sugar_cane, sand");
  });

  it("stands each patch on a pad at the campus floor, stretched to the main building's edge, and sends one to its near side", () => {
    const campus = { x1: -48, z1: -49, x2: 48, z2: 49, floorY: 63 };
    const placed = placeGrounds(CAMPUS.grounds, { x: 0, z: 0 }, () => { throw new Error("a pad needs no ground read"); }, [campus]);
    for (const p of placed) {
      expect(p.pad).toMatchObject({ y: 63, z2: -50 });
      expect(p.spot.z).toBe(Math.max(...p.cells.map((c) => c.z)) + 1);
      expect(p.cells.every((c) => !inBuilding([campus], c) && c.x >= p.pad!.x1 && c.x <= p.pad!.x2 && c.z >= p.pad!.z1 && c.z <= p.pad!.z2)).toBe(true);
      expect(p.cells.some((c) => c.y === 64)).toBe(true);
    }
    // The wood's spot is the main building's nearest way in from the north (schematic x 37: world -11).
    expect(placed[0].spot).toEqual({ x: -11, z: -50 });
    const boxes = groundsBoxes(placed);
    expect(boxes.slice(0, 9).map((b) => b.block)).toEqual(Array(3).fill(["dirt", "grass_block", "air"]).flat());
    expect(boxes[2]).toMatchObject({ y1: 64, y2: 83 });
    // Far from every building, a patch keeps a pad of its own, not stretched.
    const far = padFor(placeGrounds([{ ...CAMPUS.grounds[1], z: -200 }], { x: 0, z: 0 }, () => 0)[0], [campus])!;
    expect([far.pad.z2, far.spot]).toEqual([-196, { x: 6, z: -197 }]);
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
    expect(NOTHING_NEAR.test(nothingNear("raw_iron", 32))).toBe(true);
  });
});

describe("the grounds refilled each night", () => {
  const [wood, , pond] = placeGrounds(CAMPUS.grounds, { x: 0, z: 0 }, () => 64);

  it("puts back only what is gone, in the patches' order, and nothing where someone stands", () => {
    const logs = gatherable(wood), sand = gatherable(pond).filter((c) => c.block === "sand"), cane = gatherable(pond).filter((c) => c.block === "sugar_cane");
    const standing = gatherable(wood).concat(gatherable(pond)).filter((c) => c !== logs[0] && c !== logs[1] && c !== sand[0] && c !== cane[0]);
    const { put, refill } = refillCells([wood, pond], standing, (c) => c === logs[1]);
    expect(put).toEqual([logs[0], sand[0], cane[0]]);
    expect(refill).toEqual({ blocks: { oak_log: 1, sand: 1, sugar_cane: 1 }, onPlayer: 1 });
    expect(refillCells([wood, pond], [...gatherable(wood), ...gatherable(pond)], () => false).put).toEqual([]);
  });

  it("asks Minecraft whether a player is in a cell, then sets the block only on air, and counts as under someone only who is", () => {
    const [a, b, c, d] = gatherable(wood);
    expect(playerInCommand(a)).toBe(`execute if entity @a[x=${a.x},y=${a.y},z=${a.z},dx=0,dy=0,dz=0]`);
    expect(refillCommand(a)).toBe(`setblock ${a.x} ${a.y} ${a.z} oak_log keep`);
    // The server as it answers over RCON (checked live, 2026-12-21): a failed setblock under `execute … run` says
    // nothing, as a player in the way does, so the old one-command refill counted every standing block as under someone.
    const player = c, unloaded = d, cut = new Set([a, c, d].map((x) => `${x.x} ${x.y} ${x.z}`));
    const sent: string[] = [];
    const rcon = (cmd: string) => {
      sent.push(cmd);
      const m = /(-?\d+)[ ,=y]+(-?\d+)[ ,=z]+(-?\d+)/.exec(cmd.replace(/x=|y=|z=/g, ""))!, at = `${m[1]} ${m[2]} ${m[3]}`;
      if (cmd.startsWith("execute if entity")) return at === `${player.x} ${player.y} ${player.z}` ? "Test passed, count: 1" : "Test failed";
      if (at === `${unloaded.x} ${unloaded.y} ${unloaded.z}`) return "That position is not loaded";
      if (cmd.startsWith("execute")) return "";
      return cut.has(at) ? `Changed the block at ${at.replaceAll(" ", ", ")}` : "Could not set the block";
    };
    const r = refillMinecraft([a, b, c, d], rcon);
    expect(r).toEqual({ blocks: { oak_log: 1 }, onPlayer: 1, failed: [`${refillCommand(d)}: That position is not loaded`] });
    expect(sent.filter((x) => x.startsWith("setblock"))).toEqual([refillCommand(a), refillCommand(b), refillCommand(d)]);
    // Everyone asleep in a dorm and nothing cut: nothing is under anyone, nothing put back.
    expect(refillMinecraft(gatherable(wood), (cmd) => cmd.startsWith("execute") ? "Test failed" : "Could not set the block")).toEqual({ blocks: {}, onPlayer: 0, failed: [] });
  });

  it("refills the text twin's wood as the night falls, as many as were cut that day", async () => {
    const scenario = Scenario.parse({
      id: "refill", description: "", world: "A wood.", agents: [{ name: "Ana", description: "" }],
      actions: ["say", "collect", "wait"],
      grounds: [{ kind: "wood", name: "the wood", where: "east", x: 12, z: 0 }],
      days: { count: 2, dayMinutes: 0.5, reflection: false },
      budget: { seconds: 60, stepsPerAgent: 60 },
    });
    const r = await runInText({ scenario, scenarioSha256: "test", backend: helloPolicy(), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-refill-")) });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const night = events.findIndex((e) => e.type === "phase" && e.night);
    const cut = events.slice(0, night).flatMap((e) => (e.type === "result" && Array.isArray(e.gathered) ? e.gathered : [])).length;
    const refill = events.find((e) => e.type === "world" && e.grounds === "refill");
    expect(cut).toBeGreaterThan(0);
    expect(refill).toMatchObject({ night: 1, placed: cut, blocks: { oak_log: cut }, onPlayer: 0 });
  });
});

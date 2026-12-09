// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { UNDO_FILE, runInMinecraft, stage } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { dropSnapshot, listSnapshots, rcon } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/** Two agents placed on a 12 by 10 quartz hall's footprint: the engine builds it around them, moves
 *  them onto its floor, tells them where they are, and takes it down when the run ends. */
const scenario = Scenario.parse({
  id: "e2e-buildings",
  description: "A hall built, described and removed.",
  world: "A field.",
  agents: ["BldAna", "BldBob"].map((name) => ({ name, description: "" })),
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 2 },
  zones: [{ name: "hall", x1: -6, z1: -5, x2: 5, z2: 4 }],
  buildings: { list: [{ zone: "hall", height: 6, floor: "stone", walls: "quartz_block", windows: 3, columns: { every: 4, block: "stone_bricks" }, door: { side: "south", width: 1 } }] },
  actions: ["wait"],
  budget: { seconds: 40, stepsPerAgent: 5 },
});

describe("a building in Minecraft", () => {
  let events: RunEvent[], dir: string;
  const during: Record<string, string> = {};

  beforeAll(async () => {
    loadEnv();
    const backend = new ScriptedBackend("buildings", (req) => {
      // At the first call the hall stands: read its blocks around the door the agent is told of.
      const door = req.messages.at(-1)?.content.match(/the door is on the south side, at (-?\d+) (-?\d+) (-?\d+)/);
      if (door && !during.door) {
        const [x, y, z] = door.slice(1).map(Number);
        during.door = rcon(`execute if block ${x} ${y} ${z} air`);
        during.wall = rcon(`execute if block ${x + 1} ${y} ${z} quartz_block`);
        during.lintel = rcon(`execute if block ${x} ${y + 3} ${z} quartz_block`);
        during.floor = rcon(`execute if block ${x} ${y - 1} ${z - 1} stone`);
        during.at = `${x} ${y} ${z}`;
      }
      return '{"action":"wait","seconds":4}';
    });
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    dir = run.dir;
    events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  });

  it("builds the hall: an open door in a quartz wall, on a stone floor", () => {
    expect(during).toMatchObject({ door: "Test passed", wall: "Test passed", lintel: "Test passed", floor: "Test passed" });
  });

  it("tells each agent, from inside, what the building is and that the other is inside too", () => {
    const places = events.filter((e) => e.type === "observation").map((e) => (e.observation as { place?: string }).place);
    expect(places.length).toBeGreaterThan(0);
    for (const p of places) expect(p).toMatch(/^You are inside the hall: 12 by 10 blocks, the ceiling 6 blocks above the floor; stone floor, quartz block walls, glass windows, stone bricks columns; the door is on the south side, at -?\d+ -?\d+ -?\d+\. 1 other is inside\.$/);
  });

  it("logs the building with its hash, and analysis counts the time inside", () => {
    const world = events.find((e) => e.type === "world" && Array.isArray(e.buildings))!;
    expect((world.buildings as { built: boolean; sha256: string }[])[0]).toMatchObject({ built: true, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const analysis = JSON.parse(readFileSync(join(dir, "analysis.json"), "utf8"));
    expect(analysis.buildings.seconds.BldAna).toMatchObject({ outdoors: 0, hall: expect.any(Number) });
    expect(analysis.buildings.seconds.BldAna.hall).toBeGreaterThan(0);
  });

  it("puts back every block it changed when the run ends", () => {
    expect(events.some((e) => e.type === "world" && e.buildings === "removed")).toBe(true);
    expect(rcon(`execute if block ${during.at.split(" ").map((v, i) => (i === 0 ? Number(v) + 1 : v)).join(" ")} quartz_block`)).toMatch(/failed/);
    const undo = readFileSync(join(dir, UNDO_FILE), "utf8").trim().split("\n").filter((c) => c.startsWith("fill ") && !c.endsWith(" air"));
    expect(undo.length).toBeGreaterThan(0);
    for (const cmd of undo) {
      const [, x1, y1, z1, x2, y2, z2, block] = cmd.split(" ");
      for (const [x, y, z] of [[x1, y1, z1], [x2, y2, z2]]) expect(rcon(`execute if block ${x} ${y} ${z} ${block}`), cmd).toBe("Test passed");
    }
  });
});

describe("a building in a staged world", () => {
  it("is built around the centre the staging placed the agents on", async () => {
    loadEnv();
    const name = "e2e-buildings-staged";
    if (listSnapshots().includes(name)) dropSnapshot(name);
    await stage(scenario, name, await baseSnapshot());
    try {
      const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend: new ScriptedBackend("wait", () => '{"action":"wait","seconds":4}'), label: "e2e", seed: 0, freshWorld: false, snapshot: name });
      const events: RunEvent[] = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
      expect(events.some((e) => e.type === "world" && e.buildings === "removed")).toBe(true);
      const places = events.filter((e) => e.type === "observation").map((e) => (e.observation as { place?: string }).place);
      expect(places.length).toBeGreaterThan(0);
      for (const p of places) expect(p).toMatch(/^You are inside the hall: 12 by 10 blocks/);
    } finally {
      dropSnapshot(name);
    }
  });
});

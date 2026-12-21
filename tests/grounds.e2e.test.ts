// pnpm test:e2e tests/grounds.e2e.test.ts: needs Docker, the accepted EULA and SIM_HOME/schematics/campus.schem; skipped without it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv, simHome } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { baseSnapshot } from "./e2e-world.js";

loadEnv();
const present = existsSync(join(simHome(), "schematics", "campus.schem"));
const CAMPUS = JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/campus-life.json"), "utf8"));

/**
 * The campus's grounds on their pads, and the smoke check before the run (src/sim/smoke.ts): Hugo, the last agent, is
 * handed the meal and a quest piece, walks from inside the campus to each patch and collects a block, within an
 * action's 20 s each, and is put in classroom 2 to make quest 2's wooden pickaxe from two logs (planks and sticks in
 * the hand, the pickaxe at the table); the run then starts. A night falls with both asleep in their dorms, and the refill counts no
 * one in the grounds.
 */
const scenario = () => Scenario.parse({
  id: "e2e-grounds",
  description: "The grounds within reach, the smoke check, a night's refill.",
  world: "A campus.",
  agents: [{ name: "Tomas", description: "" }, { name: "Ana", description: "" }, { name: "Hugo", description: "" }],
  setup: ["time set day", "gamerule doDaylightCycle false", "gamerule doWeatherCycle false", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 2 },
  actions: ["say", "go_to", "collect", "wait"],
  zones: [{ name: "campus", x1: -48, z1: -49, x2: 48, z2: 49 }],
  buildings: { list: [{ zone: "campus", schematic: "campus.schem", names: "rooms/campus.names.json" }] },
  days: { count: 2, dayMinutes: 1, reflection: false, homes: { Tomas: "dorm-9", Ana: "dorm-1", Hugo: "dorm-2" } },
  institution: {
    roles: { assigned: { Tomas: "teacher" }, default: "student" },
    timetable: [
      { name: "project", seconds: 30 },
      { name: "lunch", seconds: 30, room: "canteen" },
    ],
  },
  project: { period: "project", rooms: ["classroom-2"], quests: CAMPUS.project.quests.slice(0, 2) },
  grounds: CAMPUS.grounds,
  hunger: { drain: 3 },
  budget: { seconds: 150, stepsPerAgent: 40 },
  actionTimeoutSeconds: 20,
});

describe.skipIf(!present)("the grounds within reach in Minecraft", () => {
  let events: RunEvent[];
  const setup = (cmd: string) => events.filter((e) => e.type === "setup" && e.command === cmd).map((e) => String(e.output));

  beforeAll(async () => {
    const wait = () => new ScriptedBackend("wait", () => '{"action":"wait","seconds":15}');
    const run = await runInMinecraft({ scenario: scenario(), scenarioSha256: "e2e", backend: wait(), label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  }, 900_000);

  it("stands every patch on a pad at the campus floor beside the main building", () => {
    const g = events.find((e) => e.type === "world" && Array.isArray(e.grounds))!.grounds as { name: string; pad: { y: number; z2: number }; blocks: Record<string, number> }[];
    expect(g.map((p) => [p.name, p.pad.y, p.pad.z2])).toEqual([["the wood", 63, -50], ["the quarry", 63, -50], ["the pond", 63, -50]]);
    expect(g[0].blocks).toEqual({ oak_log: 64 });
  });

  it("passes the smoke check: a meal and a piece handed, quest 2 made at the table, each patch walked to and gathered from", () => {
    expect(setup("smoke meal")).toEqual(["handed"]);
    expect(setup("smoke quest piece")).toEqual(["handed"]);
    expect(setup("smoke craft oak_planks")).toEqual(["you crafted 8 oak_planks"]);
    expect(setup("smoke craft stick")).toEqual(["you crafted 4 stick"]);
    expect(setup("smoke craft wooden_pickaxe")).toEqual(["you crafted 1 wooden_pickaxe"]);
    for (const p of ["the wood", "the quarry", "the pond"]) {
      expect(setup(`smoke walk to ${p}`)[0]).toMatch(/^you reached/);
      expect(setup(`smoke collect in ${p}`)[0]).toMatch(/^you collected [1-9]/);
    }
    expect(setup("smoke done")[0]).toMatch(/^passed in \d+ s$/);
    const refill = JSON.parse(setup("smoke refill")[0]);
    expect(refill.onPlayer).toBe(0);
    expect(Object.keys(refill.blocks).sort()).toEqual(["oak_log", "stone", "sugar_cane"]);
  });

  it("refills at night with no one counted in the grounds, everyone being in a dorm, and nothing to put back", () => {
    const night = events.find((e) => e.type === "world" && e.grounds === "refill");
    expect(night).toMatchObject({ night: 1, placed: 0, onPlayer: 0 });
  });
});

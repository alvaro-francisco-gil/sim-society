// pnpm test:e2e tests/campus.e2e.test.ts: needs Docker, the accepted EULA and SIM_HOME/schematics/campus.schem
// (never in the repo: docs/plans/ongoing/campus-life.md, "Licence"); skipped without it.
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

/**
 * Two days on the campus, one period each. Ana wakes in dorm-1, walks to classroom-1, up to the hall and
 * back down to her dorm; she is moved home at night, and on day 2 walks up to the hall, from there to the
 * library (floor 4) straight over it, and down to the canteen. Bob waits in dorm-2. Walks change nothing in the world (src/world/minecraft/body.ts,
 * walkingOnly), and doors stay open (src/world/schematic.ts, forWalking).
 */
const scenario = () => Scenario.parse({
  id: "e2e-campus",
  description: "Walks between the campus's rooms across floors, and a night home.",
  world: "A campus.",
  agents: ["Ana", "Bob"].map((name) => ({ name, description: "" })),
  setup: ["time set day", "gamerule doDaylightCycle false", "gamerule doWeatherCycle false", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 2 },
  actions: ["go_to", "wait"],
  zones: [{ name: "campus", x1: -48, z1: -49, x2: 48, z2: 49 }],
  buildings: { list: [{ zone: "campus", schematic: "campus.schem", names: "rooms/campus.names.json" }] },
  days: { count: 2, dayMinutes: 3, reflection: false, homes: { Ana: "dorm-1", Bob: "dorm-2" } },
  institution: { timetable: [{ name: "day", seconds: 180 }] },
  budget: { seconds: 360, stepsPerAgent: 60 },
  actionTimeoutSeconds: 20,
});

describe.skipIf(!present)("the campus in Minecraft", () => {
  let events: RunEvent[], dir: string;
  const plan: Record<number, string[]> = { 1: ["classroom-1", "hall", "dorm-1"], 2: ["hall", "library", "canteen"] };

  beforeAll(async () => {
    let day = 1;
    const ana = new ScriptedBackend("ana", (req) => {
      if (req.messages.at(-1)!.content.includes("Day 2 of 2 begins")) day = 2;
      const next = plan[day].shift();
      return next ? JSON.stringify({ action: "go_to_room", room: next }) : '{"action":"wait","seconds":15}';
    });
    const run = await runInMinecraft({ scenario: scenario(), scenarioSha256: "e2e", backend: new ScriptedBackend("bob", () => '{"action":"wait","seconds":15}'), agentBackends: { Ana: ana }, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    dir = run.dir;
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  }, 900_000);

  it("walks from a dorm to a classroom, up to the hall, from the hall up to the library over it, and back down", () => {
    const results = events.filter((e) => e.type === "result" && e.agent === "Ana" && /^you (are in|did not get into)/.test(String(e.message))).map((e) => e.message);
    expect(results).toEqual(["you are in classroom 1", "you are in the hall", "you are in dorm 1", "you are in the hall", "you are in the library", "you are in the canteen"]);
  });

  it("starts everyone at home and moves them home as night falls", () => {
    expect(events.filter((e) => e.type === "home").map((e) => `${e.agent} ${e.room} ${e.when}`)).toEqual(["Ana dorm-1 start", "Bob dorm-2 start", "Ana dorm-1 night-1", "Bob dorm-2 night-1"]);
    const night = events.find((e) => e.type === "phase" && e.name === "night-1")!.t as number;
    const first = events.find((e) => e.type === "observation" && e.agent === "Ana" && (e.t as number) > night)!;
    expect((first.observation as { place: string }).place).toMatch(/^You are in dorm 1, on floor/);
  });

  it("breaks nothing on the way: a dug block would have been picked up", () => {
    const summary = JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")) as { agents: { name: string; finalInventory: Record<string, number> }[] };
    expect(summary.agents.find((a) => a.name === "Ana")!.finalInventory).toEqual({});
  });
});

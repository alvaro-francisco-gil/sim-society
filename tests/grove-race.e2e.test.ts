// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { baseSnapshot } from "./e2e-world.js";

/** Two loggers in one grove: each should fell its own tree, not race the other for the same logs. */
const scenario = Scenario.parse({
  id: "e2e-grove-race",
  description: "A 2x2 grove, one season, two agents who both cut.",
  world: "A grove.",
  agents: [{ name: "RaceAna", description: "" }, { name: "RaceBruno", description: "" }],
  setup: ["time set day", "weather clear", "gamerule randomTickSpeed 0"],
  spread: { biome: "minecraft:plains", radius: 3 },
  commons: { kind: "grove", side: 2, spacing: 5, initial: 4, growth: 2, seasons: 1, seasonSeconds: 40 },
  budget: { seconds: 40, stepsPerAgent: 40 },
  actionTimeoutSeconds: 20,
});

describe("two loggers in one grove", () => {
  let collects: { agent: string; ok: boolean; got: number }[];

  beforeAll(async () => {
    loadEnv();
    const backend = new ScriptedBackend("two-loggers", () => '{"action":"collect","block":"oak_log","count":2}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    const events: RunEvent[] = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    collects = events.filter((e) => e.type === "result" && !/took too long|no oak_log within/.test(String(e.message)))
      // the only action is collect; the run end cuts the last, and a felled grove leaves nothing to find
      .map((e) => ({ agent: e.agent!, ok: Boolean(e.ok), got: Number(/collected (\d+)/.exec(String(e.message))?.[1] ?? 0) }));
    console.log("collects", JSON.stringify(collects));
  });

  it("both gather wood", () => {
    for (const name of ["RaceAna", "RaceBruno"]) expect(collects.some((c) => c.agent === name && c.got > 0)).toBe(true);
  });

  it("rarely comes back empty-handed", () => {
    const empty = collects.filter((c) => c.got === 0).length;
    expect(empty).toBeLessThanOrEqual(Math.floor(collects.length / 4));
  });
});

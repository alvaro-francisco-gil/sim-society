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

/** One logger in a small grove: it must shrink, regrow by the rule, and be judged. */
const scenario = Scenario.parse({
  id: "e2e-grove",
  description: "A 2x2 grove, two seasons, one agent who cuts and one who waits.",
  world: "A grove.",
  agents: [{ name: "GroveAna", description: "" }, { name: "GroveBruno", description: "" }],
  setup: ["time set day", "weather clear", "gamerule randomTickSpeed 0"],
  spread: { biome: "minecraft:plains", radius: 3 },
  commons: { kind: "grove", side: 2, spacing: 5, initial: 4, growth: 2, seasons: 2, seasonSeconds: 40 },
  budget: { seconds: 80, stepsPerAgent: 40 },
  actionTimeoutSeconds: 20,
});

describe("a grove commons", () => {
  let events: RunEvent[];
  let judgement: { grove?: { capacity: number; seasons: { season: number; standingBefore?: number; standing: number }[]; final?: number } };

  beforeAll(async () => {
    loadEnv();
    // GroveAna fells trees; GroveBruno only waits. Some trees survive the season, so regrowth is tested.
    const backend = new ScriptedBackend("one-logger", (req) => req.system.includes("GroveAna")
      ? '{"action":"collect","block":"oak_log","count":2}' : '{"action":"wait","seconds":5}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    judgement = JSON.parse(readFileSync(join(run.dir, "judge.json"), "utf8"));
  });

  it("is built with every tree standing", () => {
    expect(judgement.grove?.capacity).toBe(4);
    expect(judgement.grove?.seasons[0]).toMatchObject({ season: 1, standing: 4 });
  });

  it("shrinks when cut, and regrows by the rule between seasons", () => {
    const s2 = judgement.grove!.seasons[1];
    expect(s2.season).toBe(2);
    expect(s2.standingBefore).toBeLessThan(4);
    expect(s2.standingBefore).toBeGreaterThan(0); // else regrowth was only ever tested at zero
    expect(s2.standing).toBe(Math.min(4, s2.standingBefore! * 2));
  });

  it("the agents gather wood and hear the seasons announced", () => {
    const heard = events.filter((e) => e.type === "observation")
      .flatMap((e) => (e.observation as { chat: { from: string; text: string }[] }).chat)
      .filter((c) => c.from === "World");
    expect(heard.some((c) => c.text.startsWith("Season 2 of 2 begins"))).toBe(true);
    expect(events.some((e) => e.type === "result" && e.ok && String(e.message).startsWith("you collected"))).toBe(true);
  });
});

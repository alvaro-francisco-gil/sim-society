// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Analysis } from "../src/analysis/index.js";
import { loadEnv } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { baseSnapshot } from "./e2e-world.js";

/** Two agents who whisper to each other turn to face each other: the analysis sees mutual gaze. */
const scenario = Scenario.parse({
  id: "e2e-gaze",
  description: "Two agents whisper to each other.",
  world: "A field.",
  agents: [{ name: "GazeAna", description: "" }, { name: "GazeBo", description: "" }],
  setup: ["time set day", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 3 },
  budget: { seconds: 25, stepsPerAgent: 8 },
  actionTimeoutSeconds: 10,
});

describe("gaze in Minecraft", () => {
  let a: Analysis;
  beforeAll(async () => {
    loadEnv();
    const backend = new ScriptedBackend("whisperers", (req) => req.system.includes("GazeAna")
      ? '{"action":"whisper","player":"GazeBo","text":"over here"}'
      : '{"action":"whisper","player":"GazeAna","text":"I see you"}');
    const run = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    a = JSON.parse(readFileSync(join(run.dir, "analysis.json"), "utf8"));
  });

  it("logs where every agent faces", () => {
    expect(a.attention.lookSamples).toBeGreaterThan(4);
  });

  it("sees the whisperers face each other", () => {
    expect(a.attention.gaze["GazeAna>GazeBo"]).toBeGreaterThan(0.5);
    expect(a.attention.mutualGaze["GazeAna|GazeBo"]).toBeGreaterThan(0);
    expect(a.attention.addressed["GazeAna>GazeBo"]).toBeGreaterThan(0);
  });

  it("counts both speakers' whispers", () => {
    // Scripted agents answer at once and spend their steps in a burst, so this checks the counting, not a rhythm.
    expect(a.rhythm.speakers.GazeAna?.messages).toBeGreaterThan(2);
    expect(a.rhythm.speakers.GazeBo?.messages).toBeGreaterThan(2);
  });
});

// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import type { TeachingJudgement } from "../src/judge/metrics.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { skillFor } from "../src/sim/teach.js";
import { baseSnapshot } from "./e2e-world.js";

/** The opt-in test interface: a told student lays the whole 9-slot pad with one place_pattern, sees the
 *  pad counted, and is offered no note. The world grades it as it grades place_at. */
const STUDENTS = ["PatAna", "PatBruno"];
const scenario = Scenario.parse({
  id: "e2e-place-pattern",
  description: "teach-skill@2 told, with place_pattern, a counted pad and no notes in tests.",
  world: "You live in a village whose people lay patterns of coloured wool on pads.",
  agents: STUDENTS.map((name) => ({ name, description: "" })),
  setup: ["time set day", "weather clear", "gamerule doDaylightCycle false"],
  spread: { biome: "minecraft:plains", radius: 3 },
  teach: {
    version: 2, level: 3, seed: 0, slots: 9, practiceSlots: 6, kinds: 4, condition: "told", students: STUDENTS,
    testSeconds: 30, teachSeconds: 5, placePattern: true, notesInTests: false, countedPad: true,
  },
  budget: { seconds: 80, stepsPerAgent: 200 },
  actionTimeoutSeconds: 25,
});

describe("place_pattern in Minecraft", () => {
  let events: RunEvent[];
  let teaching: TeachingJudgement;
  let systems: string[];

  beforeAll(async () => {
    loadEnv();
    const { pattern } = skillFor(scenario.teach!);
    systems = [];
    const backend = new ScriptedBackend("pattern", (req) => {
      systems.push(req.system);
      const pad = /your pad: (.*)/.exec(String(req.messages.at(-1)?.content ?? ""))?.[1] ?? "";
      if (!/empty: /.test(pad)) return '{"action":"wait","seconds":3}';
      return req.system.includes("You are told the village's rule")
        ? JSON.stringify({ action: "place_pattern", blocks: pattern })
        : '{"action":"wait","seconds":3}';
    });
    const r = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend, label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
    events = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    teaching = (JSON.parse(readFileSync(join(r.dir, "judge.json"), "utf8")) as { teaching: TeachingJudgement }).teaching;
  }, 300_000);

  it("lays the whole pad in one action, graded exact", () => {
    const laid = events.filter((e) => e.type === "result" && String(e.message).startsWith("you laid 9 blocks"));
    expect(laid.length).toBe(STUDENTS.length);
    expect(teaching.mean.post).toBe(1);
    expect(teaching.mean.exactPost).toBe(1);
  });

  it("shows the pad counted, and offers no note in tests", () => {
    const pad = events.find((e) => e.type === "observation" && (e.observation as { world?: string[] }).world?.[0]?.startsWith("your pad:"));
    expect((pad!.observation as { world: string[] }).world[0]).toMatch(/^your pad: 9 slots, 0 filled, empty: 1, 2, 3, 4, 5, 6, 7, 8, 9\. slot 1 empty/);
    const test = systems.find((s) => s.includes("TEST, ALONE"))!;
    expect(test).toContain('"action":"place_pattern"');
    expect(test).not.toContain('"action":"note"');
  });
});

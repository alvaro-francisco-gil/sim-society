// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import type { TeachingJudgement } from "../src/judge/metrics.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { skillFor } from "../src/sim/teach.js";
import { WOOL } from "../src/world/minecraft/pad.js";
import { baseSnapshot } from "./e2e-world.js";

/**
 * teach-skill@2's noise floor (experiments 2026-12-05-noise-floor-v2 and -v2b): on 9-slot sand pads, scripted
 * students who know the skill lay it right in the post-test of `told`, and students who guess score
 * near chance, so the world grades a rule-following student and the skill cannot be guessed.
 */
const STUDENTS = ["FloorAna", "FloorBruno", "FloorCarla", "FloorDario"];
const KINDS = 4;

function scenarioFor(condition: "told" | "no-teacher", seed: number) {
  return Scenario.parse({
    id: `e2e-teach2-${condition}`,
    description: "The teach-skill@2 noise floor: scripted students who know the skill, or guess.",
    world: "You live in a village whose people lay patterns of coloured wool on pads.",
    agents: STUDENTS.map((name) => ({ name, description: "" })),
    setup: ["time set day", "weather clear", "gamerule doDaylightCycle false"],
    spread: { biome: "minecraft:plains", radius: 3 },
    teach: { version: 2, level: 3, seed, slots: 9, practiceSlots: 6, kinds: KINDS, condition, students: STUDENTS, testSeconds: 45, teachSeconds: 5 },
    budget: { seconds: 130, stepsPerAgent: 300 },
    actionTimeoutSeconds: 15,
  });
}

/** Knows: lays the skill's pattern in the post-test of `told`. Otherwise guesses each empty slot. */
function student(pattern: string[], seed: number) {
  const h = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
  return new ScriptedBackend("floor2", (req) => {
    const pad = /your pad: (?:.*?\. )?(slot 1 .*)/.exec(String(req.messages.at(-1)?.content ?? ""))?.[1];
    if (!pad) return '{"action":"wait","seconds":2}';
    const now = pad.split(", ").map((s) => s.split(" ")[2]);
    const knows = req.system.includes("You are told the village's rule");
    const me = /You are (\w+)/.exec(req.system)![1];
    const i = knows ? now.findIndex((b, k) => b !== pattern[k]) : now.indexOf("empty");
    if (i < 0) return '{"action":"wait","seconds":3}';
    // A hash of the slot alone cycles through the kinds slot by slot, which a repeating rule can match
    // everywhere or nowhere (seed 2 scored 0 in 2026-12-05-noise-floor-v2b): scramble it first.
    const mix = (x: number) => { x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return (x ^ (x >>> 16)) >>> 0; };
    const block = knows ? pattern[i] : WOOL[mix(h(`${me}:${seed}:${i}:${req.system.slice(0, 60)}`)) % KINDS];
    return JSON.stringify({ action: "place_at", block, slot: i + 1 });
  });
}

async function run(condition: "told" | "no-teacher", seed: number) {
  const scenario = scenarioFor(condition, seed);
  const { pattern } = skillFor(scenario.teach!);
  const r = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend: student(pattern, seed), label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
  const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const teaching = (JSON.parse(readFileSync(join(r.dir, "judge.json"), "utf8")) as { teaching: TeachingJudgement }).teaching;
  console.log(`noise floor v2 ${condition} seed ${seed}:`, JSON.stringify(teaching.mean), r.runId);
  return { events, teaching };
}

// NOISE_SEEDS=2,3 runs other dev skills (experiments name the seeds they ran).
for (const seed of (process.env.NOISE_SEEDS ?? "0,1").split(",").map(Number)) {
  describe(`the teach-skill@2 noise floor, seed ${seed}`, () => {
    let told: Awaited<ReturnType<typeof run>>, guess: Awaited<ReturnType<typeof run>>;
    beforeAll(async () => {
      loadEnv();
      told = await run("told", seed);
      guess = await run("no-teacher", seed);
    }, 600_000);

    it("logs version 2, the rule, sand test pads and a 9-slot pattern", () => {
      const setup = told.events.find((e) => e.type === "world" && e.teach === "setup")!;
      expect(setup).toMatchObject({ version: 2, level: 3, testGround: "sand", practiceSlots: 6 });
      expect(setup.pattern).toHaveLength(9);
      expect(String(setup.rule)).toMatch(/sand/);
    });

    it("grades students who know the skill at 90% or more", () => {
      expect(told.teaching.mean.n).toBe(STUDENTS.length);
      expect(told.teaching.mean.post).toBeGreaterThanOrEqual(0.9);
    });

    it("grades students who guess near chance, before and after", () => {
      for (const score of [told.teaching.mean.pre, guess.teaching.mean.pre, guess.teaching.mean.post]) {
        expect(score).toBeGreaterThan(0.05);
        expect(score).toBeLessThan(0.5); // chance is about 0.25; 36 slots per test
      }
    });
  });
}

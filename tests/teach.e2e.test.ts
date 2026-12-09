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
import { WOOL } from "../src/world/minecraft/pad.js";
import { baseSnapshot } from "./e2e-world.js";

/**
 * The teach-skill judge's noise floor, as a plumbing check: scripted students who are told the
 * pattern must lay it right (the world can grade a student who knows), and students who are not
 * must score near chance, 1 / kinds per slot (the skill cannot be guessed, and the judge does not
 * leak it). Not an experiment: no model, no claim.
 */
const SLOTS = 6, KINDS = 4;
const STUDENTS = ["FloorAna", "FloorBruno", "FloorCarla", "FloorDario"];

/** A student's fixed policy: lay the pattern if the prompt tells it, else guess each empty slot. */
function student(seed: number) {
  const h = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
  return new ScriptedBackend("floor", (req) => {
    const pad = /your pad: (?:.*?\. )?(slot 1 .*)/.exec(String(req.messages.at(-1)?.content ?? ""))?.[1];
    if (!pad) return '{"action":"wait","seconds":2}'; // the lesson: nobody teaches
    const now = pad.split(", ").map((s) => s.split(" ")[2]);
    const told = /You are told the pattern: (.*?)\./.exec(req.system)?.[1]?.split(", ").map((s) => s.split(" ")[2]);
    const me = /You are (\w+)/.exec(req.system)![1];
    const i = told ? now.findIndex((b, k) => b !== told[k]) : now.indexOf("empty");
    if (i < 0) return '{"action":"wait","seconds":3}';
    const block = told ? told[i] : WOOL[h(`${me}:${seed}:${i}:${req.system.slice(0, 40)}`) % KINDS];
    return JSON.stringify({ action: "place_at", block, slot: i + 1 });
  });
}

async function run(condition: "told" | "no-teacher", seed: number) {
  const scenario = Scenario.parse({
    id: `e2e-teach-${condition}`,
    description: "The teach-skill noise floor: scripted students, told the pattern or not.",
    world: "You live in a village whose people lay patterns of coloured wool on stone pads.",
    agents: STUDENTS.map((name) => ({ name, description: "" })),
    setup: ["time set day", "weather clear", "gamerule doDaylightCycle false"],
    spread: { biome: "minecraft:plains", radius: 3 },
    teach: { seed, slots: SLOTS, kinds: KINDS, condition, students: STUDENTS, testSeconds: 35, teachSeconds: 5 },
    budget: { seconds: 110, stepsPerAgent: 200 },
    actionTimeoutSeconds: 15,
  });
  const r = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend: student(seed), label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
  const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const teaching = (JSON.parse(readFileSync(join(r.dir, "judge.json"), "utf8")) as { teaching: TeachingJudgement }).teaching;
  console.log(`noise floor ${condition} seed ${seed}:`, JSON.stringify(teaching.mean), r.dir);
  return { events, teaching };
}

for (const seed of [0, 1]) {
  describe(`the teach-skill noise floor, seed ${seed}`, () => {
    let told: Awaited<ReturnType<typeof run>>, guess: Awaited<ReturnType<typeof run>>;
    beforeAll(async () => {
      loadEnv();
      told = await run("told", seed);
      guess = await run("no-teacher", seed);
    }, 600_000);

    it("logs the pattern, then each student's pad after each test", () => {
      for (const { events } of [told, guess]) {
        const setup = events.find((e) => e.type === "world" && e.teach === "setup")!;
        expect(setup.pattern).toHaveLength(SLOTS);
        expect(events.filter((e) => e.type === "world" && e.teach === "test")).toHaveLength(2 * STUDENTS.length);
        expect(events.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["pre-test", "lesson", "post-test"]);
      }
    });

    it("grades students who know the pattern at 90% or more", () => {
      expect(told.teaching.mean.n).toBe(STUDENTS.length);
      expect(told.teaching.mean.post).toBeGreaterThanOrEqual(0.9);
    });

    it("grades students who guess near chance, before and after", () => {
      for (const score of [told.teaching.mean.pre, guess.teaching.mean.pre, guess.teaching.mean.post]) {
        expect(score).toBeGreaterThan(0.05);
        expect(score).toBeLessThan(0.55); // chance is 0.25; 24 slots per test
      }
    });
  });
}

// pnpm test:e2e: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import type { TeachingJudgement } from "../src/judge/metrics.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { skillFor } from "../src/sim/teach.js";
import { runInText } from "../src/sim/text-run.js";
import { WOOL } from "../src/world/minecraft/pad.js";
import { baseSnapshot } from "./e2e-world.js";

/**
 * A-text-twin-equivalent, where the body plays no part: the same scripted students in Minecraft and
 * in the text twin see pads described the same way, make the same placements, and the judge grades them
 * the same. Where they differ is what the twin leaves out (walking, the world's own refusals).
 */
const STUDENTS = ["TwinAna", "TwinBruno", "TwinCarla"];

function scenarioFor(condition: "told" | "no-teacher") {
  return Scenario.parse({
    id: `e2e-twin-${condition}`, description: "The same scripted students in both settings.",
    world: "You live in a village whose people lay patterns of coloured wool on pads.",
    agents: STUDENTS.map((name) => ({ name, description: "" })),
    setup: ["time set day", "weather clear", "gamerule doDaylightCycle false"],
    spread: { biome: "minecraft:plains", radius: 3 },
    teach: { version: 2, level: 3, seed: 0, slots: 9, practiceSlots: 6, kinds: 4, condition, students: STUDENTS, testSeconds: 45, teachSeconds: 5 },
    budget: { seconds: 130, stepsPerAgent: 300 }, actionTimeoutSeconds: 15,
  });
}

/** Knows the rule when told; otherwise lays a fixed guess per slot. */
function student(pattern: string[]) {
  const h = (s: string) => { let x = 2166136261; for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619); return x >>> 0; };
  return new ScriptedBackend("twin", (req) => {
    const pad = /your pad: (?:.*?\. )?(slot 1 .*)/.exec(String(req.messages.at(-1)?.content ?? ""))?.[1];
    if (!pad) return '{"action":"wait","seconds":2}';
    const now = pad.split(", ").map((s) => s.split(" ")[2]);
    const knows = req.system.includes("You are told the village's rule");
    const me = /You are (\w+)/.exec(req.system)![1];
    const i = knows ? now.findIndex((b, k) => b !== pattern[k]) : now.indexOf("empty");
    if (i < 0) return '{"action":"wait","seconds":3}';
    return JSON.stringify({ action: "place_at", block: knows ? pattern[i] : WOOL[h(`${me}:${i}`) % 4], slot: i + 1 });
  });
}

type Out = { events: RunEvent[]; teaching: TeachingJudgement };
const read = (dir: string): Out => ({
  events: readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l)),
  teaching: (JSON.parse(readFileSync(join(dir, "judge.json"), "utf8")) as { teaching: TeachingJudgement }).teaching,
});

/** Per student, in order: each placement with its result (ok or not), and the pads read at the end of
 *  each test. Waits are left out: how many fit after the pad is full depends on how long each
 *  placement took, which is the body's part. */
const trace = (o: Out, agent: string) => {
  const out: string[] = [];
  let placing = false;
  for (const e of o.events) {
    if (e.agent !== agent) continue;
    if (e.type === "action") { placing = (e.action as { action: string }).action === "place_at"; if (placing) out.push(JSON.stringify(e.action)); }
    else if (e.type === "result" && placing) out.push(String(e.ok));
    else if (e.type === "world" && e.teach === "test") out.push(JSON.stringify(e.pad));
  }
  return out;
};

for (const condition of ["told", "no-teacher"] as const) {
  describe(`the text twin against Minecraft, ${condition}`, () => {
    let mc: Out, text: Out;
    beforeAll(async () => {
      loadEnv();
      const scenario = scenarioFor(condition), backend = () => student(skillFor(scenario.teach!).pattern);
      const m = await runInMinecraft({ scenario, scenarioSha256: "e2e", backend: backend(), label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot() });
      const t = await runInText({ scenario, scenarioSha256: "e2e", backend: backend(), label: "e2e", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-twin-")) });
      mc = read(m.dir);
      text = read(t.dir);
      console.log(`twin ${condition}: minecraft ${JSON.stringify(mc.teaching.mean)} ${m.runId}; text ${JSON.stringify(text.teaching.mean)} ${t.runId}`);
    }, 600_000);

    it("grades every student the same in both settings", () => {
      for (const s of STUDENTS) expect(text.teaching.students[s]).toEqual(mc.teaching.students[s]);
    });

    it("gives each student the same placements and the same pads", () => {
      for (const s of STUDENTS) expect(trace(text, s)).toEqual(trace(mc, s));
    });

    it("describes the world in the same words", () => {
      const keys = (o: Out) => Object.keys(o.events.find((e) => e.type === "observation")!.observation as object).sort();
      expect(keys(text)).toEqual(keys(mc));
      const firstPad = (o: Out) => (o.events.find((e) => e.type === "observation" && e.agent === STUDENTS[0])!.observation as { world: string[] }).world;
      expect(firstPad(text)).toEqual(firstPad(mc));
    });
  });
}

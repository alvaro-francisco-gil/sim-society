// pnpm test:e2e tests/exam.e2e.test.ts: needs Docker and the accepted EULA; restores snapshot base and starts the server.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/env.js";
import type { ExamAnalysis } from "../src/analysis/exam.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { Exam, examSkill } from "../src/sim/exam.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { EXAM_Y } from "../src/world/minecraft/exam-room.js";
import { rcon } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";

/**
 * One period between two exams, inside a building and with the grounds' rules on (nothing breaks on the building's
 * footprint, nothing is placed anywhere): Ana knows the rule after class, Bruno guesses red and corrects one slot.
 */
const scenario = () => Scenario.parse({
  id: "e2e-exam", description: "Exams in Minecraft.", world: "A campus.",
  agents: ["Tomas", "Ana", "Bruno"].map((name) => ({ name, description: "" })),
  setup: ["time set day", "gamerule doDaylightCycle false", "weather clear"],
  afterPlacement: ["give Ana wooden_pickaxe[damage=7] 1", "give Ana oak_log 5", "item replace entity Ana armor.chest with leather_chestplate[dyed_color=5978665]"],
  spread: { biome: "minecraft:plains", radius: 2 },
  zones: [{ name: "hall", x1: -8, z1: -8, x2: 8, z2: 8 }],
  buildings: { list: [{ zone: "hall", height: 5 }] },
  grounds: [{ kind: "wood", name: "the wood", where: "north of the hall", x: 0, z: -24 }],
  actions: ["say", "wait"],
  institution: { roles: { assigned: { Tomas: "teacher" }, default: "student" }, timetable: [{ name: "class", seconds: 6 }] },
  exam: { seed: 3, seconds: 20 },
  budget: { seconds: 55, stepsPerAgent: 60 }, actionTimeoutSeconds: 15,
});

describe("exams in Minecraft", () => {
  let events: RunEvent[], exam: ExamAnalysis;
  const inClass: Record<string, string> = {}, before: Record<string, string> = {};
  // Stack by stack: the whole inventory in one reply is cut short.
  const things = () => [0, 1, 2, 3].map((i) => rcon(`data get entity Ana Inventory[${i}]`)).join("\n");

  beforeAll(async () => {
    const { pattern } = examSkill(Exam.parse(scenario().exam));
    const student = (knows: (system: string) => boolean) => (req: { system: string; messages: { content: string }[] }) => {
      const pad = /your pad: .*?\. (slot 1 .*)/.exec(req.messages.at(-1)!.content)?.[1];
      if (!pad) { inClass.things ??= things(); return '{"action":"wait","seconds":5}'; }
      const now = pad.split(", ").map((s) => s.split(" ")[2]), know = knows(req.system);
      const want = pattern.map((b, i) => (know || i === 0 ? b : "red_wool"));
      const lay = now.map((b, i) => (b === "empty" ? (i === 0 && !know ? "yellow_wool" : want[i]) : b !== want[i] ? want[i] : undefined));
      const i = lay.findIndex(Boolean);
      return i < 0 ? '{"action":"wait","seconds":3}' : JSON.stringify({ action: "place_at", block: lay[i], slot: i + 1 });
    };
    const r = await runInMinecraft({
      scenario: scenario(), scenarioSha256: "e2e", label: "e2e", seed: 0, freshWorld: false, snapshot: await baseSnapshot(),
      backend: new ScriptedBackend("tomas", () => '{"action":"wait","seconds":5}'),
      agentBackends: { Ana: new ScriptedBackend("ana", student((s) => s.includes("Nobody can help you now"))), Bruno: new ScriptedBackend("bruno", student(() => false)) },
    });
    events = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    exam = (JSON.parse(readFileSync(join(r.dir, "analysis.json"), "utf8")) as { exam: ExamAnalysis }).exam;
    before.dir = r.dir;
  }, 600_000);

  it("tests each student alone at its pad and grades what it laid, a block it replaced included", () => {
    expect(events.filter((e) => e.type === "phase").map((e) => e.name)).toEqual(["exam-before", "class", "exam-after"]);
    expect(events.filter((e) => e.type === "result" && !e.ok && !/^wait took too long/.test(String(e.message))).map((e) => e.message)).toEqual([]);
    const pads = events.filter((e) => e.type === "world" && e.exam === "pad");
    expect(pads).toHaveLength(4);
    for (const p of pads) expect(p.pad).not.toContain("empty");
    expect(exam.students.Ana.exams.after).toMatchObject({ score: 1, exact: true });
    expect(exam.students.Ana.exams.before.score).toBeLessThan(1);
    expect(exam.students.Bruno.exams.after.score).toBe(exam.students.Bruno.exams.before.score);
  });

  it("gives back a student's place and things, damage and dye included", () => {
    for (const what of ["damage\": 7", "oak_log", "count: 5", "dyed_color", "5978665", "Slot: 102b"]) expect(inClass.things).toContain(what);
    expect(inClass.things).not.toContain("wool");
    const inPeriod = events.slice(events.findIndex((e) => e.type === "phase" && e.name === "class")).find((e) => e.type === "observation" && e.agent === "Ana")!.observation as { position: { y: number }; inventory: Record<string, number> };
    expect(inPeriod.position.y).toBeLessThan(EXAM_Y - 100);
    expect(inPeriod.inventory).toEqual({ wooden_pickaxe: 1, oak_log: 5 });
    const s = JSON.parse(readFileSync(join(before.dir, "summary.json"), "utf8")) as { agents: { name: string; finalInventory: Record<string, number> }[] };
    expect(s.agents.find((a) => a.name === "Ana")!.finalInventory).toEqual({ wooden_pickaxe: 1, oak_log: 5 });
  });

  it("leaves nothing in the sky", () => {
    const log = events.find((e) => e.type === "setup" && e.command === "exam pads")!;
    expect(String(log.output)).toMatch(/fill commands/);
    const undo = readFileSync(join(before.dir, "buildings-undo.txt"), "utf8").split("\n").find((c) => c.includes(` ${EXAM_Y} `) || c.includes(` ${EXAM_Y - 3} `))!;
    const [, x, y, z] = /^fill (-?\d+) (-?\d+) (-?\d+)/.exec(undo)!;
    rcon(`forceload add ${x} ${z}`);
    try { expect(rcon(`execute if block ${x} ${y} ${z} air`)).toMatch(/passed/); } finally { rcon(`forceload remove ${x} ${z}`); }
  });
});

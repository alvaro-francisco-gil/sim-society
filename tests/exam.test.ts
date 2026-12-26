import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { table, cells, runNumbers } from "../scripts/probe.js";
import { type ExamAnalysis, analyzeExam, examLines } from "../src/analysis/exam.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend, helloPolicy } from "../src/llm/scripted.js";
import { EXAM_STEPS, Exam, type ExamRoom, ExamRules, examSkill } from "../src/sim/exam.js";
import { splitParts } from "../src/sim/course.js";
import type { RunEvent } from "../src/sim/log.js";
import type { Phase } from "../src/sim/run.js";
import { Scenario, applyOverride } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { examPadOrigins, slotName } from "../src/world/minecraft/exam-room.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

const CAMPUS = JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/campus-life.json"), "utf8"));
const RULE = examSkill(Exam.parse({ seed: 3 })).text;
const base = {
  id: "exam", description: "", world: "A campus.",
  agents: ["Tomas", "Ana", "Bruno", "Carla", "Diego"].map((name) => ({ name, description: "" })),
  actions: ["say", "whisper", "note", "wait"],
  institution: { roles: { assigned: { Tomas: "teacher" }, default: "student" }, timetable: [{ name: "class", seconds: 20 }, { name: "free", seconds: 20 }] },
  days: { count: 2, dayMinutes: 40 / 60 },
  exam: { seed: 3, seconds: 30 },
  budget: { seconds: 160, stepsPerAgent: 100 },
};
const run = async (scenario: Scenario, backend = helloPolicy(), agentBackends = {}) => {
  const r = await runInText({ scenario, scenarioSha256: "test", backend, agentBackends, label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-exam-")) });
  const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return { dir: r.dir, events, exam: (JSON.parse(readFileSync(join(r.dir, "analysis.json"), "utf8")) as { exam: ExamAnalysis }).exam };
};
const phases = (events: RunEvent[]) => events.filter((e) => e.type === "phase").map((e) => e.name);

it("holds the last exam past a spent budget, whichever exam that is, and no other", () => {
  const night = (day: number) => ({ name: `night-${day}`, seconds: 1, night: { day } }) as unknown as Phase;
  const held = (e: object) => new ExamRules(Exam.parse({ seed: 3, eachDay: true, ...e }), {} as ExamRoom, () => {}).phases([night(1), night(2)]).filter((p) => p.always).map((p) => p.name);
  expect(held({})).toEqual(["exam-after"]);
  expect(held({ after: false })).toEqual(["exam-day-3"]);
});

it("asks a holder to say the rule first, and hides the pad from it, only when told to", () => {
  const brief = (e: object) => {
    const rules = new ExamRules(Exam.parse({ seed: 3, ...e }), {} as ExamRoom, () => {});
    rules.begin(["Tomas", "Ana"], (n) => (n === "Tomas" ? "teacher" : "student"));
    return { teacher: rules.brief("Tomas", { name: "class", seconds: 90 })!, student: rules.brief("Ana", { name: "class", seconds: 90 })! };
  };
  const plain = brief({}), aided = brief({ teacherAid: "script", unannounced: true });
  expect(plain.teacher).toContain("a pad of 9 slots");
  expect(plain.teacher).not.toContain("word for word");
  expect(aided.teacher).toContain("Begin by saying the rule word for word");
  expect(aided.teacher).toContain("a pad whose length and ground you are not told");
  expect(aided.teacher).not.toMatch(/9 slots|village/);
  expect(aided.student).toBe(plain.student);
});

it("asks the students to write the rule down only when told to, only as it is taught, and never a person", () => {
  const rules = (e: object) => {
    const r = new ExamRules(Exam.parse({ seed: 3, ...e }), {} as ExamRoom, () => {});
    r.begin(["Tomas", "Ana"], (n) => (n === "Tomas" ? "teacher" : "student"));
    return r;
  };
  const now = { name: "class", seconds: 90 }, later = { name: "project", seconds: 90 }, plain = rules({}), aided = rules({ studentAid: "notes" }), waits = rules({ studentAid: "notes-once-heard" });
  expect(aided.brief("Ana", now)).toBe(`${plain.brief("Ana", now)} When you learn the rule, write the rule itself in your notebook, word for word: a note that you were told it will not help you.`);
  expect(waits.brief("Ana", now)).toBe(`${aided.brief("Ana", now)} Until somebody has said to you which block goes in which slot, write nothing about the rule: wait and listen, and never guess it.`);
  for (const asked of [aided, waits]) expect(asked.brief("Ana", later)).toBe(plain.brief("Ana", later));
  expect(aided.brief("Tomas", now)).toBe(plain.brief("Tomas", now));
  expect(aided.personBrief("Ana", now)).toBe(plain.personBrief("Ana", now));
});

describe("the rule given to the students in writing", () => {
  const names = ["Ana", "Bruno", "Carla", "Diego", "Elena"], teams = [["Ana", "Bruno", "Carla"], ["Diego", "Elena"]];
  const [sequence, last] = splitParts(examSkill(Exam.parse({ seed: 3 })).rule!), now = { name: "class", seconds: 90 }, later = { name: "project", seconds: 90 };
  const rules = (written: string) => {
    const r = new ExamRules(Exam.parse({ seed: 3, holders: [], written }), {} as ExamRoom, () => {});
    r.begin(["Tomas", ...names], (n) => (n === "Tomas" ? "teacher" : "student"), teams);
    return (n: string, p = now) => r.brief(n, p);
  };

  it("deals the parts so that each team holds them all, and says them only as they are read", () => {
    const brief = rules("parts");
    for (const team of teams) for (const part of [sequence, last]) expect(team.some((n) => brief(n)!.includes(part))).toBe(true);
    for (const n of names) expect([sequence, last].filter((p) => brief(n)!.includes(p))).toHaveLength(1);
    expect(brief("Diego")).toContain("The rest was given to your team: Elena.");
    expect(brief("Diego", later)).toContain("You and Elena were each given a part");
    for (const n of names) for (const p of [sequence, last]) expect(brief(n, later)).not.toContain(p);
    expect(brief("Tomas")).toBeUndefined();
  });

  it("gives everyone the whole rule, or nobody any of it", () => {
    for (const n of names) {
      expect(rules("whole")(n)).toContain(RULE);
      expect(rules("whole")(n, later)).not.toContain(RULE);
      expect(rules("none")(n)).not.toContain(sequence);
    }
  });

  it("scores the part each read apart from the part it did not", async () => {
    const { exam } = await run(Scenario.parse({ ...base, exam: { ...base.exam, holders: [], written: "parts" } }));
    expect(Object.values(exam.students).map((s) => s.given!.length)).toEqual([1, 1, 1, 1]);
    for (const s of Object.values(exam.students)) for (const x of [s.own, s.notGiven]) expect(x).toBeGreaterThanOrEqual(0);
    expect(exam.parts).toMatchObject({ own: expect.any(Number), notGiven: expect.any(Number) });
  });
});

describe("what an exam needs", () => {
  const problems = (o: object) => { const r = Scenario.safeParse({ ...base, ...o }); return r.success ? [] : r.error.issues.map((i) => i.message); };

  it("counts the exams' time, and that of actions ending late, in the budget", () => {
    expect(problems({ budget: { seconds: 146, stepsPerAgent: 100 } })).toEqual([]);
    expect(problems({ budget: { seconds: 145, stepsPerAgent: 100 } })).toEqual(["with 2 exams of 30 s the run needs a budget of 146 s (80 s of days, 60 s of exams, 6 s for actions that end late), not 145 s"]);
    expect(problems({ exam: { seed: 3, seconds: 30, eachDay: true } })[0]).toContain("with 3 exams of 30 s");
  });

  it("refuses a sealed seed, an unknown period, holder or role, no exam at all, and a run without a timetable", () => {
    expect(problems({ exam: { seed: 1000, kinds: 3, before: false, after: false, teach: ["lab"], holders: ["Zed"], role: "pupil" } })).toEqual([
      "seed 1000 is a sealed skill (1000 and up): exams use dev seeds only", "level 2 or more needs at least 4 kinds", "no exam is held: set before, after or eachDay",
      "the rule is taught in period lab, which is not in the timetable", "Zed, who holds the rule, is neither an agent nor a role", "the exam tests role pupil, which nobody has",
    ]);
    expect(problems({ institution: undefined, days: undefined })[0]).toContain("an exam needs an institution with a timetable");
  });

  it("has in Minecraft a pad for each, near the centre and apart, and a name for every inventory slot", () => {
    for (const n of [1, 4, 9, 30]) {
      const at = examPadOrigins(n, { x: 100, z: -40 }, 9, 20);
      for (const [i, a] of at.entries()) for (const b of at.slice(0, i)) expect(Math.abs(a.z - b.z) >= 20 || Math.abs(a.x - b.x) >= 9 + 20).toBe(true);
      if (n <= 9) for (const a of at) expect(Math.max(Math.abs(a.x - 100), Math.abs(a.x + 8 - 100), Math.abs(a.z + 40))).toBeLessThan(48);
    }
    expect([0, 35, 100, 103, -106].map(slotName)).toEqual(["container.0", "container.35", "armor.feet", "armor.head", "weapon.offhand"]);
    expect(() => slotName(36)).toThrow(/no inventory slot/);
  });
});

describe("exams in a run", () => {
  it("score one who knows the rule 1.0 and guessers about chance", async () => {
    const names = Array.from({ length: 60 }, (_, i) => `Student${i}`);
    const { exam } = await run(Scenario.parse({
      ...base, agents: [{ name: "Tomas", description: "" }, { name: "Ana", description: "", notes: [RULE] }, ...names.map((name) => ({ name, description: "" }))],
    }));
    for (const w of ["before", "after"]) expect(exam.students.Ana.exams[w]).toMatchObject({ score: 1, exact: true });
    const guesses = names.map((n) => exam.students[n].exams.after.score);
    expect(Math.abs(guesses.reduce((a, b) => a + b, 0) / names.length - exam.chance)).toBeLessThan(0.06);
    expect(exam.chance).toBe(0.25);
  });

  it("tell the rule to its holder in class alone, and to a student in no line of the engine's", async () => {
    const seen: Record<string, { system: string; last: string }[]> = {};
    const quiet = new ScriptedBackend("quiet", (req: CompletionRequest) => {
      (seen[/^You are (\w+),/.exec(req.system)![1]] ??= []).push({ system: req.system, last: req.messages.at(-1)!.content });
      return '{"action":"wait","seconds":5}';
    });
    const { events, exam } = await run(Scenario.parse({ ...base, exam: { ...base.exam, eachDay: true }, budget: { seconds: 200, stepsPerAgent: 100 } }), quiet);
    expect(phases(events)).toEqual(["exam-before", "class-1", "free-1", "exam-day-1", "night-1", "class-2", "free-2", "exam-after"]);
    expect(seen.Tomas.filter((p) => p.system.includes("Now: class.")).every((p) => p.system.includes(RULE) && p.system.includes("Teach it to Ana, Bruno, Carla, Diego by talking"))).toBe(true);
    expect(seen.Tomas.filter((p) => p.system.includes("Now: free.")).some((p) => p.system.includes(RULE))).toBe(false);
    for (const n of ["Ana", "Bruno", "Carla", "Diego"]) for (const p of seen[n]) expect(p.system + p.last).not.toMatch(/repeat the sequence|always gets/);
    expect(seen.Ana.find((p) => p.system.includes("Now: class."))!.system).toContain("Tomas knows the campus's rule for laying wool on a pad and can teach it to you now. At the end of each day you are tested alone");
    expect(seen.Ana.find((p) => p.system.includes("Now: free."))!.system).toContain("Tomas teaches the campus's rule for laying wool on a pad in class.");
    // A pad left empty scores nothing, and nobody told anyone.
    expect(exam.means.after).toMatchObject({ n: 4, score: 0 });
    expect(exam.told).toEqual([]);
  });

  it("shows a student its pad and notebook alone, and gives back its place, things and recent steps", async () => {
    const seen: { system: string; messages: string[] }[] = [];
    const ana = new ScriptedBackend("ana", (req) => {
      seen.push({ system: req.system, messages: req.messages.map((m) => m.content) });
      if (req.messages.at(-1)!.content.startsWith("Night falls")) return '{"notebook":["kept"]}';
      return req.system.includes("TEST, ALONE") ? '{"action":"wait","seconds":15}' : '{"action":"wait","seconds":3,"note":"remember the bell"}';
    });
    const { events } = await run(Scenario.parse({
      ...base, exam: { ...base.exam, eachDay: true }, budget: { seconds: 200, stepsPerAgent: 100 }, mind: { notes: "beside" }, actions: ["say", "note", "wait", "collect"],
      economy: { start: 1, earn: [{ kind: "wage", amount: 2 }], pay: {}, shop: [{ item: "hint", price: 1, text: "a hint" }] },
    }), helloPolicy(), { Ana: ana });
    const tests = seen.filter((p) => p.system.includes("TEST, ALONE"));
    for (const p of tests) {
      const now = p.messages.at(-1)!;
      expect(now).not.toMatch(/^(Project|Timetable|Rooms|Place|Hunger|Money|Seen):/m);
      expect(now).toContain("Players: nobody in sight");
      expect(now).toContain("World: your pad: 9 slots, 0 filled");
      expect(p.system).toContain("Your notebook");
      expect(p.system).not.toMatch(/"action":"(note|pay|buy|say)"|"note":/);
      // Its recent steps are the exam's own.
      expect(p.messages.join("\n")).not.toContain("remember the bell");
    }
    expect(tests.length).toBeGreaterThan(5);
    // The night's rewriting of the notebook follows the day, not the exam that came between.
    const night = seen.find((p) => p.messages.at(-1)!.startsWith("Night falls"))!;
    expect(night.system).toContain("Now: free.");
    expect(night.messages.length).toBeGreaterThan(2);
    // Back where it was, with what it had.
    const at = (phase: string) => {
      const i = events.findIndex((e) => e.type === "phase" && e.name === phase);
      return events.slice(i).find((e) => e.type === "observation" && e.agent === "Bruno")!.observation as { position: unknown; inventory: unknown };
    };
    expect(at("exam-before").position).not.toEqual(at("class-1").position);
    expect(at("class-1")).toMatchObject({ position: at("class-2").position, inventory: {} });
    // Four periods paid, no exam.
    expect(events.filter((e) => e.economy === "earn" && e.agent === "Bruno").map((e) => e.phase)).toEqual(["class-1", "free-1", "class-2", "free-2"]);
  });

  it("measures what was taught: who told whom, the gain, and the turns of a test kept apart from the run's", async () => {
    const teacher = new ScriptedBackend("teacher", (req) => (req.system.includes(RULE) ? JSON.stringify({ action: "whisper", player: "Ana", text: RULE }) : '{"action":"wait","seconds":5}'));
    const student = new ScriptedBackend("student", (req) => {
      const last = req.messages.at(-1)!.content;
      if (last.includes(RULE) && !req.system.includes(RULE)) return JSON.stringify({ action: "note", text: RULE });
      if (last.startsWith("Night falls")) return JSON.stringify({ notebook: req.system.includes(RULE) ? [RULE] : [] });
      if (req.system.includes("Now: free.") && req.system.includes(RULE)) return JSON.stringify({ action: "whisper", player: "Bruno", text: RULE });
      if (!req.system.includes("TEST, ALONE")) return '{"action":"wait","seconds":2}';
      return padFill(req);
    });
    const { dir, events, exam } = await run(Scenario.parse({ ...base, budget: { seconds: 160, stepsPerAgent: 30 } }), student, { Tomas: teacher });
    expect(exam.students.Ana).toMatchObject({ heardFrom: { from: "Tomas", phase: "class-1" }, exams: { after: { score: 1, exact: true } } });
    expect(exam.students.Bruno).toMatchObject({ heardFrom: { from: "Ana", phase: "free-1" }, exams: { after: { exact: true } } });
    expect(exam.students.Carla.heardFrom).toBeUndefined();
    expect(exam.told.every((m) => m.via === "whisper" && m.to.length === 1)).toBe(true);
    expect(exam.gain).toBeCloseTo((exam.students.Ana.gain! + exam.students.Bruno.gain! + exam.students.Carla.gain! + exam.students.Diego.gain!) / 4, 2);
    expect(runNumbers(dir).exam).toMatchObject({ students: 4, exact: 0.5, score: exam.means.after.score, before: exam.means.before.score });
    expect(examLines(events).join("\n")).toMatch(/Ana {11}before [\d.]+, after 1\.00 exact; first heard of it from Tomas \(class-1\)/);
    expect(EXAM_STEPS).toBeGreaterThan(30);
  });
});

/** The first empty slot, filled as the rule in the prompt wants, else with red wool. */
function padFill(req: CompletionRequest): string {
  const slot = Number(/slot (\d+) empty/.exec(req.messages.at(-1)!.content)?.[1] ?? 0);
  if (!slot) return '{"action":"wait","seconds":10}';
  return JSON.stringify({ action: "place_at", slot, block: req.system.includes(RULE) ? examSkill(Exam.parse({ seed: 3 })).pattern[slot - 1] : "red_wool" });
}

describe("the exam's numbers", () => {
  const pattern = ["red_wool", "blue_wool", "red_wool", "green_wool"];
  const pad = (which: string, agent: string, right: number) => ({ type: "world", t: 0, exam: "pad", which, agent, pad: pattern.map((b, i) => (i < right ? b : "empty")) }) as RunEvent;
  it("give the spread among students and within teams, leaving out a student who holds the rule", () => {
    const x = analyzeExam([
      { type: "world", t: 0, exam: "setup", level: 2, seed: 1, kinds: 4, blocks: ["red_wool", "blue_wool", "yellow_wool", "green_wool"], rule: "r", sequence: ["red_wool", "blue_wool"], end: "green_wool", pattern, holders: ["Hugo"], students: ["Ana", "Bruno", "Carla", "Diego", "Hugo"] },
      { type: "world", t: 0, project: "teams", teams: [{ name: "team 1", members: ["Ana", "Bruno"] }, { name: "team 2", members: ["Carla", "Diego", "Hugo"] }] },
      ...["Ana", "Bruno", "Carla", "Diego", "Hugo"].map((n) => pad("before", n, 0)),
      pad("after", "Ana", 4), pad("after", "Bruno", 4), pad("after", "Carla", 0), pad("after", "Diego", 0), pad("after", "Hugo", 4),
    ] as RunEvent[])!;
    expect(x.means.after).toMatchObject({ n: 4, score: 0.5, exact: 0.5, spread: 0.5, withinTeams: 0, teams: { "team 1": { score: 1 }, "team 2": { score: 0, n: 2 } } });
    expect(x.gain).toBe(0.5);
    expect(x.students.Hugo).toMatchObject({ holder: true, team: "team 2", gain: 1 });
  });
  it("have columns of their own in the probe table, weighted by the students tested", () => {
    const [cell] = cells({ scenario: "s.json" });
    const x = { exact: 0, shifted: 0.5, spread: 0.1 };
    const [head, row] = table([{ cell, runs: [
      { dir: "a", students: 0, probes: {}, exam: { students: 3, before: 0, score: 1, gain: 1, ...x } }, { dir: "b", students: 0, probes: {}, exam: { students: 1, before: 0.4, score: 0, gain: -0.4, ...x } },
    ] }]).split("\n");
    expect(head.split(/\s+/).slice(6)).toEqual(["tested", "exam-before", "exam-score", "exam-exact", "exam-shifted", "exam-gain", "exam-spread"]);
    expect(row.split(/\s{2,}/).slice(6)).toEqual(["4", "0.10", "0.75", "0.00", "0.50", "0.65", "0.10"]);
  });
});

describe("ways of organising the campus, by --set", () => {
  const prev = process.env.SIM_HOME;
  let names: string;
  beforeAll(() => { ({ names } = writeTwoStorey()); });
  afterAll(() => restoreSimHome(prev));
  /** campus-life's day in a house with a dorm, a classroom and a hall, with overrides. */
  const campus = (sets: string[]) => {
    const o = structuredClone(CAMPUS);
    o.zones = [TWO_ZONE];
    o.buildings = { list: [{ zone: "campus", schematic: "two.schem", names }] };
    o.days.homes = {};
    o.project.rooms = ["classroom-1", "hall"]; o.project.shelf = "hall";
    for (const p of o.institution.timetable) { delete p.places; if (p.room) p.room = "classroom-1"; }
    for (const s of ['exam={"seed":3}', "days.count=1", "days.presentation=false", ...sets]) applyOverride(o, s);
    return Scenario.parse(o);
  };

  it.each(["split", "whole"])("a one-day campus with exams runs end to end, dealt %s", async (dealing) => {
    const { events, exam } = await run(campus([`project.dealing=${dealing}`]));
    expect(phases(events)).toEqual(["exam-before", "class-1", "project-1", "lunch-1", "free-afternoon-1", "exam-after"]);
    expect(exam.exams).toEqual(["before", "after"]);
    expect(exam.means.after).toMatchObject({ n: 8, teams: { "team 1": { n: 4 }, "team 2": { n: 4 } } });
    expect(events.filter((e) => e.project === "done").length).toBeGreaterThan(3);
    const gave = events.some((e) => e.type === "action" && (e.action as { action: string }).action === "give");
    expect(gave).toBe(dealing === "split");
  }, 30_000);

  it("takes a period, or a rule that pays, out of its list by name", () => {
    const s = campus(["institution.timetable.free-afternoon=null", "institution.timetable.project.seconds=270", "economy.earn.project=null", "economy.earn.wage.amount=1"]);
    expect(s.institution!.timetable.map((p) => [p.name, p.seconds])).toEqual([["class", 90], ["project", 270], ["lunch", 75]]);
    expect(s.economy!.earn).toMatchObject([{ kind: "wage", amount: 1 }]);
    expect(() => campus(["institution.timetable.nap=null"])).toThrow("institution.timetable.nap=null: the list has no nap");
    expect(campus(["institution.timetable.3=null", "days.dayMinutes=4.75"]).institution!.timetable).toHaveLength(3);
  });
});

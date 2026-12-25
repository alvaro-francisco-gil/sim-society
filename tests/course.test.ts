import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runNumbers, cells } from "../scripts/probe.js";
import { courseTables, interval } from "../scripts/course-table.js";
import { CourseAnalysis, closestPartial, padParts, partialPads } from "../src/analysis/course.js";
import { traceTeacher, traceText } from "../src/analysis/course-trace.js";
import type { Analysis } from "../src/analysis/index.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { coursePolicy } from "../src/sim/course-policy.js";
import { Course, courseBriefs, courseProblems, courseRule, dealParts, examplePads, feedbackWords, groupsOf, points, practicePads, splitParts, testPad, withRuleSeed } from "../src/sim/course.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario, loadScenario } from "../src/sim/scenario.js";
import { Rule, applyRule, describeRule, ruleFor, wrongRule } from "../src/sim/teach.js";
import { runInText } from "../src/sim/text-run.js";
import { WOOL } from "../src/world/minecraft/pad.js";

const TEST = { name: "post", kind: "test", seconds: 60 };
const LESSON = { name: "lesson", kind: "lesson", seconds: 90 };
const FOUR = ["Ana", "Bob", "Cyd", "Dia"];

function scenario(course: Record<string, unknown>, more: Record<string, unknown> = {}) {
  const learners = (course.learners as string[] | undefined) ?? ["Ana", "Bob", "Cyd"];
  return Scenario.parse({
    id: "course-test", description: "", world: "A village.",
    agents: ["Tom", ...learners].map((name) => ({ name, description: "" })),
    course: { teacher: "Tom", learners, ...course },
    budget: { seconds: 5000, stepsPerAgent: 3000 }, ...more,
  });
}

async function play(s: Scenario, o: { seed?: number; roles?: Parameters<typeof coursePolicy>[1]; prompts?: CompletionRequest[] } = {}) {
  const seed = o.seed ?? 3, policy = coursePolicy(withRuleSeed(s.course!, seed), o.roles);
  let call = 0;
  const backend = new ScriptedBackend("course", (req) => { o.prompts?.push(structuredClone(req)); return policy["fn"](req, call++); });
  const run = await runInText({ scenario: s, scenarioSha256: "test", backend, label: "test", seed, runsDir: mkdtempSync(join(tmpdir(), "sim-course-")) });
  const ev = readFileSync(join(run.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const a = (JSON.parse(readFileSync(join(run.dir, "analysis.json"), "utf8")) as Analysis).course!;
  return { dir: run.dir, ev, a, says: (what: string) => ev.filter((e) => e.type === "world" && e.course === what) };
}
const scores = (a: CourseAnalysis, test: string) => Object.fromEntries(a.tests.find((t) => t.test === test)!.learners.map((l) => [l.agent, l.score]));
const phaseOf = (ev: RunEvent[], at: RunEvent) => ev.slice(0, ev.indexOf(at)).filter((e) => e.type === "phase").at(-1)!.name;

describe("a course's settings", () => {
  it("takes the rule from the run's seed unless it names one, and refuses sealed seeds either way", () => {
    const c = Course.parse({ learners: ["Ana"], steps: [TEST] });
    expect(withRuleSeed(c, 5).rule.seed).toBe(5);
    expect(withRuleSeed({ ...c, rule: { ...c.rule, seed: 2 } }, 5).rule.seed).toBe(2);
    expect(() => withRuleSeed(c, 1000)).toThrow(/sealed/);
    expect(() => scenario({ rule: { seed: 1000 }, steps: [TEST] })).toThrow(/sealed/);
  });

  it("is changed with --set, a step by its name or position, and a misspelt setting fails", () => {
    const file = "scenarios/course.json", steps = (o: string[]) => loadScenario(file, o).scenario.course!.steps;
    expect(steps(["course.steps.lesson.mode=show", "course.steps.2.slots=12"])).toMatchObject([{ name: "pre" }, { mode: "show" }, { slots: 12 }]);
    expect(steps(["course.steps.pre=null"]).map((s) => s.name)).toEqual(["lesson", "post"]);
    expect(steps(['course.steps.lesson={"name":"drill","kind":"practice","seconds":60}'])[1]).toMatchObject({ kind: "practice", feedback: "slots" });
    expect(() => steps(["course.steps.lesson.mod=show"])).toThrow(/mod/);
    expect(() => steps(["course.steps.lessn.mode=show"])).toThrow(/the list has no lessn/);
    expect(loadScenario(file, ["course.rule.level=1", "course.notebook=summary"]).scenario.course).toMatchObject({ rule: { level: 1 }, notebook: "summary" });
  });

  it("refuses what would spoil the test", () => {
    const problems = (o: Record<string, unknown>, budget = 5000) => courseProblems(Course.parse({ teacher: "Tom", learners: ["Ana", "Bob"], steps: [LESSON, TEST], ...o }), [{ name: "Tom" }, { name: "Ana" }, { name: "Bob" }], budget).join("; ");
    expect(problems({})).toBe("");
    expect(problems({}, 100)).toMatch(/budget \(100 s\) is shorter than the course's steps \(150 s\)/);
    expect(problems({ steps: [{ ...LESSON, mode: "show", slots: 9, ground: "sand" }, TEST] })).toMatch(/shows a pad like a test's \(9 slots, on sand\)/);
    expect(problems({ steps: [{ name: "drill", kind: "practice", seconds: 60, slots: [9], ground: "both" }, TEST] })).toMatch(/could be memorised/);
    expect(problems({ steps: [{ name: "drill", kind: "practice", seconds: 60, slots: [9], ground: "sand", sameAsTest: true }, TEST] })).toBe("");
    expect(problems({ teacher: undefined })).toMatch(/lesson needs a teacher/);
    expect(problems({ teacher: undefined, steps: [{ ...LESSON, mode: "manual" }, TEST] })).toBe("");
    expect(problems({ steps: [LESSON, { ...TEST, name: "lesson" }] })).toMatch(/share a name/);
    expect(problems({ notebook: "none", steps: [{ name: "r", kind: "read", seconds: 20, keep: true }, TEST] })).toMatch(/keep writes in the notebook/);
    expect(() => scenario({ steps: [TEST] }, { days: { count: 2, dayMinutes: 1 } })).toThrow(/days are not combined/);
  });

  it("keeps practice pads and a teacher's examples off every test pad", () => {
    const c = Course.parse({ teacher: "Tom", learners: ["Ana"], steps: [{ name: "drill", kind: "practice", seconds: 60 }, { ...TEST, name: "a", slots: 7 }, { ...TEST, name: "b", slots: 6, ground: "stone" }, TEST] });
    const tests = c.steps.flatMap((s) => (s.kind === "test" ? [testPad(c, s)] : []));
    const drill = practicePads(c, c.steps[0] as Parameters<typeof practicePads>[1]);
    expect(drill).toEqual([{ slots: 6, ground: "sand" }, { slots: 7, ground: "smooth_stone" }, { slots: 5, ground: "smooth_stone" }, { slots: 5, ground: "sand" }]);
    expect(examplePads(c).map((p) => p.ground)).toEqual(["smooth_stone", "sand"]);
    for (const p of examplePads(c)) expect(tests.map((t) => t.slots)).not.toContain(p.slots);
  });

  it("groups learners with nobody alone, and deals each group every part", () => {
    expect(groupsOf(FOUR, 3)).toEqual([FOUR]);
    expect(groupsOf([...FOUR, "Eve"], 3)).toEqual([["Ana", "Bob", "Cyd"], ["Dia", "Eve"]]);
    const names = Array.from({ length: 8 }, (_, i) => `n${i}`);
    for (const size of [2, 3, 4]) for (const parts of [1, 2, 3]) {
      const dealt = dealParts(names, size, parts);
      for (const g of groupsOf(names, size)) {
        expect(new Set(g.flatMap((n) => dealt.get(n)!)).size).toBe(parts);
        if (g.length >= parts) for (const n of g) expect(dealt.get(n)).toHaveLength(1);
      }
    }
    const rule = courseRule(withRuleSeed(Course.parse({ learners: ["Ana"], steps: [TEST] }), 0)), [seq, last, sand] = splitParts(rule);
    expect(seq).not.toContain(rule.end);
    expect(last).toContain(rule.end);
    expect(sand).toMatch(/on sand/);
    expect(sand).not.toMatch(/_wool/);
  });

  it("says who earns points, and pays own, group or teacher", () => {
    const c = (stakes: string) => Course.parse({ teacher: "Tom", learners: ["Ana", "Bob"], stakes, steps: [LESSON, TEST] });
    expect(points(c("none"), { Ana: 1, Bob: 0 })).toEqual({});
    expect(points(c("own"), { Ana: 1, Bob: 0.5 })).toEqual({ Ana: 10, Bob: 5 });
    expect(points(c("group"), { Ana: 1, Bob: 0.5 })).toEqual({ Ana: 7.5, Bob: 7.5 });
    expect(points(c("teacher"), { Ana: 1, Bob: 0.5 })).toEqual({ Tom: 7.5 });
    expect(courseBriefs(withRuleSeed(c("group"), 0)).test(1, "Ana")).toMatch(/the same points/);
    expect(courseBriefs(withRuleSeed(c("none"), 0)).lesson(0, "Ana", ["Ana", "Bob"])).not.toMatch(/points/);
  });
});

describe("a course, played in the text twin", () => {
  it("grades one who knows at 1 on every level, ground and length, and a guesser about chance", async () => {
    const steps = [["stone", 5], ["sand", 6], ["stone", 9], ["sand", 9], ["sand", 14], ["stone", 16]].map(([ground, slots], i) => ({ name: `t${i}`, kind: "test", seconds: 60, ground, slots }));
    const guesses: number[] = [];
    for (const level of [1, 2, 3]) for (const seed of [0, 1, 2]) {
      const { a } = await play(scenario({ rule: { level }, learners: ["Ana", "Bob"], steps }), { seed });
      expect(a.seed).toBe(seed);
      for (const t of a.tests) {
        expect(t.learners[0]).toMatchObject({ agent: "Ana", score: 1, exact: true, sequence: 1, closest: "whole", ...(level > 1 ? { last: true } : {}), ...(level > 2 ? { direction: true } : {}) });
        expect(t.chance.score).toBeCloseTo(0.25, 1);
        guesses.push(t.learners[1].score);
      }
    }
    expect(guesses.reduce((x, y) => x + y, 0) / guesses.length).toBeGreaterThan(0.18);
    expect(guesses.reduce((x, y) => x + y, 0) / guesses.length).toBeLessThan(0.32);
  });

  it("carries the rule from the teacher's words to the notebook to the pad, and nowhere without a notebook", async () => {
    const steps = [{ ...TEST, name: "pre" }, LESSON, TEST];
    const free = await play(scenario({ steps }));
    expect(scores(free.a, "pre")).toMatchObject({ Ana: 1 });
    expect(scores(free.a, "pre").Bob).toBeLessThan(1);
    expect(scores(free.a, "post")).toMatchObject({ Ana: 1, Bob: 1 });
    expect(free.a.tests[1].learners[1]).toMatchObject({ trace: { sequence: "right", last: "right", sand: "right" } });
    expect(free.a.tests[1].learners[1].notebook).toHaveLength(3);
    expect(free.a.teacher).toMatchObject([{ phase: "lesson", messages: 3, sequence: "right", last: "right", sand: "right" }]);
    const none = await play(scenario({ steps, notebook: "none" }));
    expect(scores(none.a, "post").Bob).toBeLessThan(1);
    expect(none.a.tests[1].learners[1].notebook).toEqual([]);
    // With memory kept, what was heard is still there without a notebook; a rest clears it.
    const kept = { steps, notebook: "none", keepMemory: true }, mind = { mind: { memorySteps: 60 } };
    expect(scores((await play(scenario(kept, mind))).a, "post").Bob).toBe(1);
    expect(scores((await play(scenario({ ...kept, steps: [steps[0], LESSON, { name: "rest", kind: "rest", seconds: 300 }, TEST] }, mind))).a, "post").Bob).toBeLessThan(1);
  });

  it("asks for one summary after each learning step, which replaces the one before", async () => {
    const prompts: CompletionRequest[] = [];
    const { ev, a } = await play(scenario({ notebook: "summary", steps: [LESSON, { name: "talk", kind: "peers", seconds: 60 }, TEST] }, { mind: { memorySteps: 60 } }), { prompts });
    const written = ev.filter((e) => e.type === "note" && e.writeUp);
    expect(written.map((e) => e.from)).toEqual(["lesson", "lesson", "lesson", "talk", "talk", "talk"]);
    expect(written[4].before).toEqual(written[1].after);
    expect(a.tests[0].learners[1]).toMatchObject({ score: 1, notebook: [written[4].text] });
    expect(prompts.some((p) => p.system.includes('{"action":"note"'))).toBe(false);
  });

  it("holds each lesson mode to its own means", async () => {
    const mode = (m: string, more = {}, course = {}) => play(scenario({ steps: [{ ...LESSON, mode: m, ...more }, TEST], ...course }));
    for (const m of ["manual", "script"]) {
      const { a, ev } = await mode(m);
      expect(scores(a, "post").Bob).toBe(1);
      expect(ev.find((e) => e.type === "phase")!.agents).not.toContain("Tom");
      expect(a.teacher).toEqual([]);
    }
    expect(scores((await mode("none")).a, "post").Bob).toBeLessThan(1);
    // Taught wrong, the learner lays the wrong rule, no slot of it right.
    const wrong = (await mode("wrong")).a;
    expect(wrong.tests[0].learners[1]).toMatchObject({ score: 0, trace: { sequence: "wrong", last: "wrong", sand: "right" } });
    expect(wrong.teacher[0]).toMatchObject({ sequence: "wrong", last: "wrong" });
    // Showing on both grounds: two pads, the second after the first is full, both right, not a word.
    const show = await mode("show", { ground: "both" });
    const shown = show.says("shown"), rule = courseRule(withRuleSeed(scenario({ steps: [TEST] }).course!, 3));
    expect(shown.map((e) => [e.ground, e.pad])).toEqual([["smooth_stone", applyRule(rule, 6, "smooth_stone")], ["sand", applyRule(rule, 6, "sand")]]);
    expect(show.a.teacher).toEqual([]);
    const seen = show.ev.filter((e) => e.type === "observation" && e.agent === "Bob").map((e) => JSON.stringify(e.observation));
    expect(seen.some((o) => o.includes("the practice pad (6 slots, on sand)"))).toBe(true);
    // A recap says the whole rule near the end, even after a lesson that said nothing.
    const recap = await mode("show", { recap: true });
    expect(recap.says("said")).toMatchObject([{ what: "recap", as: "Tom", text: describeRule(rule), t: 60_000 }]);
    expect(scores(recap.a, "post").Bob).toBe(1);
  });

  it("teaches one learner at a time, the others out of earshot", async () => {
    const { ev, a } = await play(scenario({ steps: [{ ...LESSON, groups: "one" }, TEST] }));
    expect(ev.filter((e) => e.type === "phase").map((e) => [e.name, e.seconds])).toEqual([["lesson-Ana", 30], ["lesson-Bob", 30], ["lesson-Cyd", 30], ["post", 60]]);
    for (const e of ev.filter((x) => x.type === "observation" && String(phaseOf(ev, x)).startsWith("lesson-")))
      expect((e.observation as { nearbyPlayers: unknown[] }).nearbyPlayers).toHaveLength(1);
    expect(scores(a, "post").Bob).toBe(1);
  });

  it("says plainly that every slot was wrong, naming no others that were right", () => {
    const spec = { slots: 2, ground: "smooth_stone" as const }, pattern = ["red_wool", "blue_wool"];
    expect(feedbackWords("slots", { spec, pattern, pad: ["blue_wool", "red_wool"] })).toMatch(/: every slot was wrong$/);
    expect(feedbackWords("slots", { spec, pattern, pad: ["red_wool", "red_wool"] })).toMatch(/: the wrong slots were 2; the others were right$/);
  });

  it("gives true feedback on every filled pad, then a fresh pad of another length or ground", async () => {
    for (const feedback of ["none", "again", "other", "count", "slots", "answer"]) {
      const { ev, a, says } = await play(scenario({ steps: [{ name: "drill", kind: "practice", seconds: 60, feedback }, TEST] }), { roles: { Ana: "knows", Bob: "guesses", Cyd: "guesses" } });
      const filled = says("practice").filter((e) => e.finished);
      expect(a.practice.map((p) => p.agent).sort()).toEqual(["Ana", "Bob", "Cyd"]);
      expect(a.practice.find((p) => p.agent === "Ana")).toMatchObject({ best: 1, last: 1 });
      const bobs = filled.filter((e) => e.agent === "Bob");
      expect(bobs.length).toBeGreaterThan(3);
      expect(new Set(bobs.slice(0, 5).map((e) => `${e.slots} ${e.ground}`)).size).toBe(5);
      for (const e of filled) expect([e.slots, e.ground]).not.toEqual([9, "sand"]);
      for (const e of bobs.slice(0, -1)) {
        const after = ev.slice(ev.indexOf(e)).find((x) => x.type === "observation" && x.agent === "Bob")!.observation as { world: string[] };
        const pad = e.pad as string[], pattern = e.pattern as string[], wrong = pad.flatMap((b, i) => (b === pattern[i] ? [] : [i + 1])), said = after.world.slice(0, -1).join();
        expect(after.world.at(-1)).toMatch(/^your pad \(\d+ slots, on (sand|smooth stone)\): \d+ slots, 0 filled/);
        if (feedback === "none") expect(said).toBe("");
        if (feedback === "again") expect(said).toMatch(/is finished: try again$/);
        if (feedback === "count") expect(said).toContain(`${pad.length - wrong.length} of ${pad.length} slots were right`);
        if (feedback === "slots") expect(said).toContain(!wrong.length ? "every slot was right" : wrong.length === pattern.length ? "every slot was wrong" : `the wrong slots were ${wrong.join(", ")};`);
        if (feedback === "answer") expect(said).toContain(wrong.length ? `the right pad was ${pattern.map((b, i) => `slot ${i + 1} ${b}`).join(", ")}` : "every slot was right");
        if (feedback === "other") {
          const about = /^(Ana|Cyd)'s last pad \((\d+) slots, on ([a-z ]+)\): (.*)$/.exec(said);
          if (!about) { expect(said).toBe("no other learner has finished a pad yet"); continue; }
          const theirs = ev.slice(0, ev.indexOf(e)).filter((x) => x.course === "practice" && x.agent === about[1] && x.finished).at(-1)!;
          const laid = { spec: { slots: Number(theirs.slots), ground: theirs.ground as "sand" }, pattern: theirs.pattern as string[], pad: theirs.pad as string[] };
          expect(said).toBe(feedbackWords("other", laid, { name: about[1], ...laid }));
        }
      }
    }
  });

  it("lets a teacher stand by the practice, seeing the pads", async () => {
    const { ev, a } = await play(scenario({ steps: [{ name: "drill", kind: "practice", seconds: 60, teacher: true, feedback: "none" }, TEST] }));
    const saw = ev.filter((e) => e.type === "observation" && e.agent === "Tom").map((e) => (e.observation as { world: string[] }).world.join());
    expect(saw.at(-1)).toMatch(/Ana's pad .*Ana's last filled pad .*Bob's pad .*Cyd's pad/);
    expect(scores(a, "post").Bob).toBe(1);
  });

  it("deals the parts, has each say its own first, and passes the rule on within a group only", async () => {
    const learners = [...FOUR, "Eve", "Fay"], listens = Object.fromEntries(learners.map((n) => [n, "listens" as const]));
    const read = { name: "read", kind: "read", seconds: 30, parts: "split" }, talk = { name: "talk", kind: "peers", seconds: 90, opening: "parts" };
    const s = scenario({ learners, steps: [read, { ...TEST, name: "alone" }, talk, TEST] });
    const { ev, a, says } = await play(s, { roles: listens });
    expect(says("given")[0].parts).toEqual({ Ana: ["sequence"], Bob: ["last"], Cyd: ["direction"], Dia: ["sequence"], Eve: ["last"], Fay: ["direction"] });
    expect(a.tests[0].learners[0]).toMatchObject({ closest: expect.not.stringMatching("whole"), trace: { sequence: "right", last: "absent", sand: "absent" } });
    expect(a.tests[0].mean!.notGiven).toBeLessThan(1);
    expect(a.tests[1].mean).toMatchObject({ score: 1, notGiven: 1 });
    const asked = ev.filter((e) => e.type === "action" && e.asked);
    expect(asked.map((e) => e.agent).sort()).toEqual([...learners].sort());
    for (const e of ev.filter((x) => x.type === "observation" && x.agent === "Dia"))
      for (const l of (e.observation as { chat: { from: string }[] }).chat) expect(["Eve", "Fay"]).toContain(l.from);
    // Kept in the notebook word for word, with nothing to write.
    const one = scenario({ steps: [{ name: "read", kind: "read", seconds: 10, keep: true, who: ["Ana"] }, { name: "lesson", kind: "lesson", seconds: 20, mode: "wrong" }, TEST] });
    const some = await play(one);
    expect(some.ev.filter((e) => e.course === "given")[0].parts).toEqual({ Ana: expect.any(Array) });
    expect(some.ev.find((e) => e.type === "phase" && e.name === "read")!.agents).toEqual(["Ana"]);
    for (const l of some.a.tests.at(-1)!.learners) expect(l.asWrong).toBeGreaterThanOrEqual(0);
    expect(() => scenario({ steps: [{ name: "r", kind: "read", seconds: 20, parts: "split", who: ["Zed"] }, TEST] })).toThrow(/Zed, who reads, is not a learner.*leave out who/s);
    // A wrong rule from somebody: said and kept in their name, never as true, and counted in the pads tried after it.
    const from = "Tom, the village's teacher, wrote this for you";
    const wrong = scenario({ steps: [{ name: "read", kind: "read", seconds: 10, keep: true, from, rule: "wrong" }, { name: "tries", kind: "practice", seconds: 40 }, TEST] });
    const w = await play(wrong), wrongText = `${from}: ${describeRule(wrongRule(ruleFor(w.a.seed, 4, 3), 4))}`;
    expect(w.a.tests[0].learners[2].notebook).toEqual([wrongText]);
    expect(courseBriefs(withRuleSeed(wrong.course!, w.a.seed)).read(0, "Ana")).toContain(wrongText);
    expect(JSON.stringify(w.ev.filter((e) => e.type === "observation" || e.type === "note"))).not.toContain(w.a.rule);
    expect(w.a.tests[0].learners[0].notGiven).toBeUndefined();
    for (const p of w.a.practice) expect(p.asWrong).toBeLessThanOrEqual(p.attempts);
    expect(() => scenario({ steps: [{ name: "r", kind: "read", seconds: 20, parts: "split", rule: "wrong" }, TEST] })).toThrow(/is read whole/);
    const keep = await play(scenario({ steps: [{ name: "read", kind: "read", seconds: 10, keep: true }, TEST] }));
    expect(keep.a.tests[0].learners[2].notebook).toEqual([keep.a.rule]);
  });

  it("tests a teacher on the same pad, told the rule, and a learner told it", async () => {
    const { a } = await play(scenario({ steps: [{ ...TEST, who: "all", told: true }, { ...TEST, name: "teacher", who: "teacher" }] }));
    expect(a.tests[0]).toMatchObject({ teacher: { agent: "Tom", score: 1 }, mean: { n: 3 } });
    expect(scores(a, "post").Bob).toBe(1);
    expect(a.tests[1].mean).toBeUndefined();
  });

  it("does not tell the teacher an unannounced test's pad, and tells it the others", () => {
    const steps = [LESSON, { ...TEST, name: "a", slots: 8, ground: "sand" }, { ...TEST, name: "b", slots: 7, ground: "stone", unannounced: true }];
    const teacher = courseBriefs(withRuleSeed(scenario({ steps }).course!, 0)).lesson(0, "Tom", ["Ana"]);
    expect(teacher).toContain("on a pad of 8 slots laid on sand, then on a pad whose length and ground you are not told.");
    expect(teacher).not.toContain("7 slots");
  });

  it("gives the teacher what teacherAid says", () => {
    const brief = (teacherAid: string) => courseBriefs(withRuleSeed(scenario({ teacherAid, steps: [LESSON, TEST] }).course!, 0)).lesson(0, "Tom", ["Ana"]);
    expect(brief("none")).not.toMatch(/examples|word for word/);
    expect(brief("examples")).toMatch(/a pad of 6 slots on smooth stone: slot 1 .*; and a pad of 7 slots on sand: slot 1 /);
    expect(brief("script")).toMatch(/word for word, one message for each sentence/);
  });

  it("is read by the probe: a column a test, an interval over runs, every learner's score kept", async () => {
    const s = scenario({ steps: [{ ...TEST, name: "pre" }, LESSON, TEST] });
    const runs = await Promise.all([0, 1, 2].map(async (seed) => ({ seed, ...runNumbers((await play(s, { seed })).dir) })));
    expect(runs[1].course!.tests[1].learners.map((l) => l.agent)).toEqual(["Ana", "Bob", "Cyd"]);
    const out = courseTables([{ key: "talk", total: 3, runs: runs.map((r) => ({ seed: r.seed, course: r.course! })) }]);
    expect(out.split("\n")[0]).toMatch(/pre: strict \[95%\] exact +post: strict \[95%\] exact/);
    expect(out.split("\n")[1]).toMatch(/^talk +3\/3 +9 .* 0\.\d\d \[0\.\d\d, 0\.\d\d\] 0\.67$/);
    expect(cells({ scenario: "s", variants: { a: { "course.steps": [TEST], "course.notebook": "none" } } })[0].set).toEqual([`course.steps=${JSON.stringify([TEST])}`, 'course.notebook="none"']);
  });
});

describe("the interval", () => {
  it("draws whole runs, so learners who share a rule do not narrow it", () => {
    expect(interval([[1, 1, 1], [0, 0, 0]])).toEqual([0, 1]);
    expect(interval([[1, 0, 1]])).toBeUndefined();
  });
});

describe("a pad taken apart", () => {
  const rule: Rule = { level: 3, sequence: ["red_wool", "blue_wool", "yellow_wool"], end: "green_wool", reverseOnSand: true };
  const lay = (r: Rule, g: "sand" | "smooth_stone") => applyRule(r, 9, g);
  const { end: _, ...noEnd } = rule;

  it("tells which part of the rule was laid", () => {
    expect(padParts(rule, "sand", lay(rule, "sand"))).toEqual({ sequence: 1, last: true, direction: true });
    expect(padParts(rule, "sand", lay(rule, "smooth_stone"))).toEqual({ sequence: 1, last: true, direction: false });
    expect(padParts(rule, "sand", lay(noEnd, "sand"))).toEqual({ sequence: 1, last: false, direction: true });
    expect(padParts(rule, "smooth_stone", lay(rule, "smooth_stone"))).toMatchObject({ direction: true });
    expect(padParts(rule, "sand", Array(9).fill("empty"))).toEqual({ sequence: 0, last: false, direction: false });
    expect(padParts({ level: 1, sequence: rule.sequence, reverseOnSand: false }, "smooth_stone", lay(noEnd, "smooth_stone"))).toEqual({ sequence: 1 });
  });

  it("names the closest partial rule, and none for a scattered pad", () => {
    const pads = partialPads(rule, 9, "sand", 6), close = (p: string[]) => closestPartial(pads, p);
    expect(close(lay(rule, "sand"))).toBe("whole");
    expect(close(lay(rule, "smooth_stone"))).toBe("not reversed");
    expect(close(lay(noEnd, "sand"))).toBe("no end block");
    expect(close(lay({ ...noEnd, sequence: [...rule.sequence, "green_wool"] }, "smooth_stone"))).toBe("end block in the cycle");
    const shown = applyRule(rule, 6, "smooth_stone");
    expect(close([...shown, ...shown.slice(0, 3)])).toBe("practice pad copied");
    expect(close(lay({ ...rule, sequence: ["blue_wool", "red_wool", "yellow_wool"] }, "sand"))).toBe("wrong order");
    expect(close(Array(9).fill("red_wool"))).toBe("none");
    expect(close(Array(9).fill("empty"))).toBe("none");
  });
});

describe("the rule read in a text", () => {
  const kinds = WOOL.slice(0, 4);
  // Seed-0-like rule: green, yellow, and blue at the end. Texts are Qwen3-4B's and others', from old runs.
  const two: Rule = { level: 3, sequence: ["green_wool", "yellow_wool"], end: "blue_wool", reverseOnSand: true };
  const three: Rule = { level: 3, sequence: ["yellow_wool", "red_wool", "green_wool"], end: "blue_wool", reverseOnSand: true };
  const read = (r: Rule, t: string) => traceText(r, t, kinds);

  it("finds the rule in its own words and in an agent's, and calls the wrong one wrong", () => {
    for (const r of [two, three]) {
      expect(read(r, describeRule(r))).toEqual({ sequence: "right", last: "right", sand: "right", worked: "absent" });
      expect(read(r, describeRule(wrongRule(r, 4)))).toMatchObject({ sequence: "wrong", last: "wrong", sand: "right" });
    }
    expect(read(two, "The pattern starts at slot 1 with green_wool, then yellow_wool, repeating until the last slot, which gets blue_wool. On a pad on sand, we reverse the sequence, starting from the last slot and going back to the first, with blue_wool in slot 1.")).toMatchObject({ last: "right", sand: "right" });
    expect(read(two, "I need to understand the village's rule for laying colored wool on pads.")).toEqual({ sequence: "absent", last: "absent", sand: "absent", worked: "absent" });
  });

  it("finds the end block put in the wrong place on sand", () => {
    expect(read(two, "The village's rule is to lay wool on a pad on sand by reversing the sequence, with the last slot always getting blue_wool.")).toMatchObject({ last: "wrong", sand: "right" });
    expect(read(two, "The last slot is green.").last).toBe("wrong");
    expect(read(two, "The last slot is blue, and on sand slot 1 is blue.").last).toBe("right");
  });

  it("tells an end block said with the sequence from one taken into the cycle", () => {
    expect(read(three, "Repeat yellow, red, green, and then blue for the last slot.").sequence).toBe("right");
    expect(read(three, "yellow, red, green, blue repeated").sequence).toBe("wrong");
    expect(read(three, "yellow, red, green, blue").sequence).toBe("absent");
    expect(read(three, "The blocks are red, blue, yellow and green.").sequence).toBe("absent");
    expect(read(three, "red, yellow, green over and over").sequence).toBe("wrong");
  });

  it("checks a worked list against every pad of the rule", () => {
    expect(read(two, "slot 1 green, slot 2 yellow, slot 3 green, slot 4 blue").worked).toBe("right");
    expect(read(two, "On sand: slot 9 blue, slot 8 yellow, slot 7 green").worked).toBe("wrong");
    expect(read(two, "slot 1 green, slot 2 yellow").worked).toBe("absent");
    // A whole pad told as a row of colours (an 8B teacher's, two colours swapped).
    expect(read(three, "On sand it is: blue, green, red, yellow, green, red, yellow.")).toMatchObject({ worked: "right", sequence: "absent" });
    expect(read(three, "On sand it is: blue, red, green, yellow, red, green, yellow.")).toMatchObject({ worked: "wrong", sequence: "absent" });
  });

  it("reads a reversal kept off sand, or put on stone, as wrong", () => {
    expect(read(two, "On sand, do not reverse it.").sand).toBe("wrong");
    expect(read(two, "On sand, don't forget to reverse it.").sand).toBe("right");
    expect(read(two, "On stone the pattern is reversed.").sand).toBe("wrong");
    expect(read(two, "On stone lay it as usual, but on sand backwards.").sand).toBe("right");
    expect(read(two, "Reverse the pattern sometimes.").sand).toBe("absent");
  });

  it("keeps the messages where a teacher went wrong", () => {
    const t = traceTeacher(two, ["Hello!", "The last slot always gets blue.", "The last slot always gets red."], kinds);
    expect(t).toMatchObject({ messages: 3, last: "mixed", counts: { last: [1, 1] }, evidence: ["The last slot always gets red."] });
  });
});

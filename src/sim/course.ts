/**
 * A course: a lesson plan as configuration. A hidden rule (teach-skill@2's family, src/sim/teach.ts), an
 * optional teacher, some learners, and an ordered list of steps (tests, lessons, practice, talk among
 * learners, reading, rests), so a way of organising learning is a scenario setting and not code. The world
 * grades every test and every practice pad; src/analysis/course.ts reads them. The judge does not read these
 * runs. Text twin only for now. Every setting: docs/course.md.
 */
import { z } from "zod";
import type { ActionName } from "../agent/actions.js";
import { scoreTest } from "../judge/metrics.js";
import { WOOL } from "../world/minecraft/pad.js";
import { Ground, Rule, SEALED_FROM, Skill, Teach, applyRule, briefs, describePattern, describeRule, groundName, ruleFor, ruleParts, sayRuleFirst, skillFor, wrongRule } from "./teach.js";

const slots = z.number().int().min(2).max(16);
const oneGround = z.enum(["stone", "sand"]), grounds = z.enum(["stone", "sand", "both"]);
const groundsOf = (g: z.infer<typeof grounds>): Ground[] => (g === "both" ? ["smooth_stone", "sand"] : [g === "sand" ? "sand" : "smooth_stone"]);
/** A step's name is a path's key (--set course.steps.<name>...), so it is never a number. */
const step = { name: z.string().regex(/^[a-z][a-z0-9-]*$/, "a step's name is lowercase letters, digits and -, starting with a letter"), seconds: z.number().int().min(5) };
/** A pad that is not a test's may equal a test pad in length and ground only when the step says so here. */
const sameAsTest = z.boolean().default(false);

// Strict objects throughout: a misspelt --set must fail, not quietly run the unchanged course.
export const CourseStep = z.discriminatedUnion("kind", [
  /** Each alone at its own pad, no notes. slots, ground: the pad (the rule's own by default); told: the rule is
   *  in the prompt (the ceiling); unannounced: the teacher is not told this pad, so it cannot dictate it; who: a teacher tested is always told the rule. */
  z.strictObject({ kind: z.literal("test"), ...step, slots: slots.optional(), ground: oneGround.optional(), told: z.boolean().default(false), who: z.enum(["learners", "teacher", "all"]).default("learners"), unannounced: z.boolean().default(false) }),
  /** talk, show (on a practice pad, silent), both; wrong: talk with a wrong rule; script: the rule said once in the
   *  teacher's name by the engine, no teacher model; manual: the rule in writing, no teacher; none: neither.
   *  groups "one": one learner at a time, the step's seconds shared equally. slots, ground: the shown pad.
   *  recap: near its end the engine says the whole rule in the teacher's name. */
  z.strictObject({ kind: z.literal("lesson"), ...step, mode: z.enum(["talk", "show", "talk-and-show", "wrong", "script", "manual", "none"]).default("talk"), groups: z.enum(["class", "one"]).default("class"), slots: slots.optional(), ground: grounds.default("stone"), sameAsTest, recap: z.boolean().default(false) }),
  /** Each lays pads itself, a fresh one after each filled one. slots, ground: the pads' lengths and grounds, taken
   *  in turn. feedback "again" and "other" are controls: "try again", and a true comment on another's pad. */
  z.strictObject({ kind: z.literal("practice"), ...step, feedback: z.enum(["none", "again", "other", "count", "slots", "answer"]).default("slots"), teacher: z.boolean().default(false), slots: z.array(slots).min(1).optional(), ground: grounds.optional(), sameAsTest }),
  /** Learners talk without the teacher, in groups out of each other's earshot. opening "parts": first each is asked, in turn, to say what it has. */
  z.strictObject({ kind: z.literal("peers"), ...step, size: z.number().int().min(2).default(3), opening: z.enum(["free", "parts"]).default("free") }),
  /** The rule in writing: all of it, or its parts dealt out within each group of `size`. keep: it is put in the notebook too, word for word.
   *  who: only these learners read; the others wait and are told nothing of it.
   *  from: who wrote it or where it was found, a clause said before it ("Tomas, who knows the rule, wrote this for you") and kept with it.
   *  rule "wrong": it says the wrong teacher's rule. */
  z.strictObject({ kind: z.literal("read"), ...step, parts: z.enum(["all", "split"]).default("all"), size: z.number().int().min(2).default(3), keep: z.boolean().default(false), who: z.array(z.string()).min(1).optional(), from: z.string().regex(/^[^.!?:]+$/, "from is a clause, with no full stop or colon").optional(), rule: z.enum(["true", "wrong"]).default("true") }),
  /** Time passes and recent memory is cleared, whatever keepMemory says. */
  z.strictObject({ kind: z.literal("rest"), ...step }),
]);
export type CourseStep = z.infer<typeof CourseStep>;
export type StepOf<K extends CourseStep["kind"]> = Extract<CourseStep, { kind: K }>;

export const Course = z.strictObject({
  rule: z.strictObject({
    /** 1, a repeating sequence; 2, and an end block; 3, and reversed on sand (tests are then on sand). */
    level: z.number().int().min(1).max(3).default(3),
    /** Which rule. Absent, the run's --seed: runs with different seeds are different rules. */
    seed: z.number().int().min(0).optional(),
    /** Slots on a test pad, unless the test says otherwise. */
    slots: slots.default(9),
    /** Slots on the pad a teacher shows on, and about which practice pads vary; 3 fewer than slots by default. */
    practiceSlots: slots.optional(),
    kinds: z.number().int().min(2).max(WOOL.length).default(4),
  }).prefault({}),
  teacher: z.string().optional(),
  learners: z.array(z.string()).min(1),
  steps: z.array(CourseStep).min(1),
  /** free: agents write notes as they like; none: no notebook; summary: after each learning step each learner
   *  writes the rule as it understands it, which replaces what it wrote before. */
  notebook: z.enum(["free", "none", "summary"]).default("free"),
  summaryChars: z.number().int().min(50).max(1200).default(600),
  /** Points for the tests, stated in the briefs: for one's own pad, the learners' mean to each, or it to the teacher. */
  stakes: z.enum(["none", "own", "group", "teacher"]).default("none"),
  /** What the teacher has beyond the rule. examples: worked pads that are right, on both grounds, of no test pad's
   *  length; script: it is asked to say the rule word for word first. */
  teacherAid: z.enum(["none", "examples", "script"]).default("none"),
  /** Keep the recent steps from one step to the next; by default only the notebook carries over. */
  keepMemory: z.boolean().default(false),
  countedPad: z.boolean().default(true),
  spacing: z.number().int().min(17, "under 17 blocks learners see each other's pads being laid").default(20),
});
export type Course = z.infer<typeof Course>;
/** A course whose rule is settled (withRuleSeed). */
export type SeededCourse = Course & { rule: { seed: number } };

export const LEARNING: readonly CourseStep["kind"][] = ["lesson", "practice", "peers", "read"];
const TEACHER_TALKS: readonly string[] = ["talk", "talk-and-show", "wrong"];
const SHOWS: readonly string[] = ["show", "talk-and-show"];
export const shows = (s: StepOf<"lesson">) => SHOWS.includes(s.mode);
/** Whether the teacher agent itself takes part in a lesson. */
export const teacherActs = (s: StepOf<"lesson">) => TEACHER_TALKS.includes(s.mode) || shows(s);

const sealed = (seed: number) => `seed ${seed} is a sealed skill (${SEALED_FROM} and up): courses use dev seeds only`;

/** The course with its rule settled: the seed it names, else the run's. */
export function withRuleSeed(c: Course, runSeed: number): SeededCourse {
  const seed = c.rule.seed ?? runSeed;
  if (seed >= SEALED_FROM) throw new Error(sealed(seed));
  return { ...c, rule: { ...c.rule, seed } };
}

export const courseRule = (c: SeededCourse): Rule => ruleFor(c.rule.seed, c.rule.kinds, c.rule.level);

export interface PadSpec { slots: number; ground: Ground }
const samePad = (a: PadSpec, b: PadSpec) => a.slots === b.slots && a.ground === b.ground;
export const padWords = (p: PadSpec) => `${p.slots} slots, on ${groundName(p.ground)}`;

export const testPad = (c: Course, s: StepOf<"test">): PadSpec => ({ slots: s.slots ?? c.rule.slots, ground: groundsOf(s.ground ?? (c.rule.level >= 3 ? "sand" : "stone"))[0] });
const testPads = (c: Course): PadSpec[] => c.steps.flatMap((s) => (s.kind === "test" ? [testPad(c, s)] : []));

export const practiceSlots = (c: Course) => c.rule.practiceSlots ?? (c.rule.slots >= 6 ? c.rule.slots - 3 : c.rule.slots + 1);
/** The pads a teacher shows the rule on, one after the other. */
export const shownPads = (c: Course, s: StepOf<"lesson">): PadSpec[] => groundsOf(s.ground).map((g) => ({ slots: s.slots ?? practiceSlots(c), ground: g }));

/** A practice step's pads, in the order they come round: every length on every ground, so no one answer fits
 *  the next pad. A pad like a test's is left out, unless the step wants it. */
export function practicePads(c: Course, s: StepOf<"practice">): PadSpec[] {
  const n = practiceSlots(c), tests = testPads(c);
  const lengths = s.slots ?? [n, n + 1, n - 1].filter((x) => x >= 2 && x <= 16);
  return lengths.flatMap((l) => groundsOf(s.ground ?? (c.rule.level >= 3 ? "both" : "stone")).map((g) => ({ slots: l, ground: g })))
    .filter((p) => s.sameAsTest || !tests.some((t) => samePad(t, p)));
}

/** Worked pads for a teacher's brief, one on each ground, neither of a test pad's length. */
export function examplePads(c: Course): PadSpec[] {
  const tests = new Set(testPads(c).map((p) => p.slots)), n = practiceSlots(c);
  const free = [n, n + 1, n - 1, ...Array.from({ length: 13 }, (_, i) => i + 4)].filter((l, i, all) => l >= 4 && l <= 16 && !tests.has(l) && all.indexOf(l) === i);
  return free.length < 2 ? [] : [{ slots: free[0], ground: "smooth_stone" }, { slots: free[1], ground: "sand" }];
}

/** Learners in groups of `size`, in their order; nobody is left alone: a last one over joins the group before. */
export function groupsOf(names: readonly string[], size: number): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < names.length; i += size) out.push(names.slice(i, i + size));
  if (out.length > 1 && out.at(-1)!.length === 1) out[out.length - 2].push(...out.pop()!);
  return out;
}

/** The rule's parts, by the names the analysis grades them under, in ruleParts' order. */
export const PARTS = ["sequence", "last", "direction"] as const;
export type Part = (typeof PARTS)[number];

/** The rule's parts as dealt out: no part tells another's (the sand part does not name the end block). */
export function splitParts(rule: Rule): string[] {
  const { end: _, ...noEnd } = rule;
  return ruleParts(rule).map((p, i) => (i === 2 ? ruleParts(noEnd).at(-1)! : p));
}

/** Which parts (from 0) each learner reads: each group holds them all, whatever its size; within a group of as many
 *  learners as parts, one each. */
export function dealParts(learners: readonly string[], size: number, parts: number): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const g of groupsOf(learners, size)) g.forEach((n, i) => {
    out.set(n, i >= parts ? [i % parts] : Array.from({ length: parts }, (_, p) => p).filter((p) => p % g.length === i));
  });
  return out;
}

export const courseSeconds = (c: Course) => c.steps.reduce((n, s) => n + s.seconds, 0);

export function courseProblems(c: Course, agents: { name: string; notes?: string[] }[], budgetSeconds: number): string[] {
  const out: string[] = [], names = agents.map((a) => a.name);
  if (c.rule.seed !== undefined && c.rule.seed >= SEALED_FROM) out.push(sealed(c.rule.seed));
  if (c.rule.level >= 2 && c.rule.kinds < 4) out.push("level 2 or more needs at least 4 kinds");
  for (const n of [...c.learners, ...(c.teacher ? [c.teacher] : [])]) if (!names.includes(n)) out.push(`${n} is not one of the scenario's agents`);
  if (new Set(c.learners).size !== c.learners.length) out.push("a learner is named twice");
  if (c.teacher && c.learners.includes(c.teacher)) out.push(`${c.teacher} cannot be teacher and learner`);
  if (new Set(c.steps.map((s) => s.name)).size !== c.steps.length) out.push("two steps share a name");
  if (!c.steps.some((s) => s.kind === "test")) out.push("a course needs a test");
  if (c.notebook === "none") for (const a of agents) if (a.notes?.length) out.push(`${a.name} starts with notes, and notebook "none" takes them away`);
  if (!c.teacher && c.stakes === "teacher") out.push("stakes for the teacher need a teacher");
  if (c.teacherAid === "script" && !c.steps.some((s) => s.kind === "lesson" && TEACHER_TALKS.includes(s.mode))) out.push("teacherAid script needs a lesson where the teacher talks");
  if (c.teacherAid === "examples" && !examplePads(c).length) out.push("the tests take every length: none is left for the teacher's examples");
  const tests = testPads(c), like = (ps: PadSpec[]) => ps.find((p) => tests.some((t) => samePad(t, p)));
  for (const s of c.steps) {
    const needs = s.kind === "lesson" ? teacherActs(s) || s.mode === "script" || s.recap : s.kind === "practice" ? s.teacher : s.kind === "test" && s.who !== "learners";
    if (!c.teacher && needs) out.push(`step ${s.name} needs a teacher`);
    if (s.kind === "test" && s.seconds < 10) out.push(`step ${s.name}: a test takes at least 10 s`);
    if (s.kind === "read" && s.keep && c.notebook !== "free") out.push(`step ${s.name}: keep writes in the notebook, so it needs notebook "free"`);
    if (s.kind === "read" && s.who) {
      for (const n of s.who) if (!c.learners.includes(n)) out.push(`step ${s.name}: ${n}, who reads, is not a learner`);
      if (s.parts === "split") out.push(`step ${s.name}: parts are dealt to every learner: leave out who`);
    }
    if (s.kind === "read" && s.parts === "split" && (s.rule === "wrong" || s.from)) out.push(`step ${s.name}: a wrong rule, or one from somebody, is read whole: leave out parts`);
    if (s.kind === "practice" && s.feedback === "other" && c.learners.length < 2) out.push(`step ${s.name}: a comment on another learner's pad needs another learner`);
    if (s.kind === "lesson") {
      if (s.recap && s.mode === "wrong") out.push(`step ${s.name}: a recap says the true rule, which a wrong lesson contradicts`);
      if (s.groups === "one" && s.seconds < 5 * c.learners.length) out.push(`step ${s.name}: ${s.seconds} s leave each learner under 5 s`);
      const p = shows(s) && !s.sameAsTest && like(shownPads(c, s));
      if (p) out.push(`step ${s.name} shows a pad like a test's (${padWords(p)}), which could be copied: change it or set sameAsTest`);
    }
    if (s.kind === "practice" && !s.sameAsTest) {
      const p = s.slots && s.ground && like(practicePads(c, { ...s, sameAsTest: true }));
      if (p) out.push(`step ${s.name} asks for a pad like a test's (${padWords(p)}), which could be memorised: change it or set sameAsTest`);
      else if (!practicePads(c, s).length) out.push(`step ${s.name}: every practice pad is like a test's: change slots or ground, or set sameAsTest`);
    }
  }
  if (budgetSeconds < courseSeconds(c)) out.push(`the budget (${budgetSeconds} s) is shorter than the course's steps (${courseSeconds(c)} s)`);
  return out;
}

/** A filled pad: what it shows and what it should. */
export interface Laid { spec: PadSpec; pattern: string[]; pad: string[] }
const wrongSlots = ({ pattern, pad }: Laid) => pattern.flatMap((b, i) => (pad[i] === b ? [] : [i + 1]));
const slotsWords = (l: Laid) => {
  const w = wrongSlots(l);
  return !w.length ? "every slot was right" : w.length === l.pattern.length ? "every slot was wrong" : `the wrong slots were ${w.join(", ")}; the others were right`;
};

/** What a learner is told of a pad it has just filled. other: another learner's last filled pad, for that control. */
export function feedbackWords(kind: StepOf<"practice">["feedback"], own: Laid, other?: Laid & { name: string }): string {
  const mine = `your last pad (${padWords(own.spec)})`;
  switch (kind) {
    case "none": return "";
    case "again": return `${mine} is finished: try again`;
    case "other": return other ? `${other.name}'s last pad (${padWords(other.spec)}): ${slotsWords(other)}` : "no other learner has finished a pad yet";
    case "count": return `${mine}: ${scoreTest(own.pattern, own.pad).right} of ${own.pattern.length} slots were right`;
    case "slots": return `${mine}: ${slotsWords(own)}`;
    case "answer": return `${mine}: you laid ${describePattern(own.pad)}; ${wrongSlots(own).length ? `the right pad was ${describePattern(own.pattern)}` : "every slot was right"}`;
  }
}

export const MAX_POINTS = 10;
/** The points of a test, by name, from the learners' strict scores. */
export function points(c: Course, scores: Record<string, number>): Record<string, number> {
  const p = (x: number) => Math.round(x * MAX_POINTS * 10) / 10;
  const xs = Object.values(scores);
  if (c.stakes === "none" || !xs.length) return {};
  const mean = p(xs.reduce((a, b) => a + b, 0) / xs.length);
  if (c.stakes === "teacher") return { [c.teacher!]: mean };
  return Object.fromEntries(Object.entries(scores).map(([n, x]) => [n, c.stakes === "own" ? p(x) : mean]));
}

/** One group's share of a lesson's time. */
export const lessonSeconds = (c: Course, s: StepOf<"lesson">) => (s.groups === "one" ? Math.floor(s.seconds / c.learners.length) : s.seconds);

const list = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** Sentences joined, the empty ones left out. */
const say = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" ");
const RULE = "the village's rule for laying wool on a pad";

/** What each agent is told in each step, and may do. Plain words, no theory vocabulary. */
export function courseBriefs(c: SeededCourse) {
  const rule = courseRule(c), text = describeRule(rule);
  // A teacher who teaches the wrong rule holds to it whenever it teaches.
  const believed = c.steps.some((s) => s.kind === "lesson" && s.mode === "wrong") ? wrongRule(rule, c.rule.kinds) : rule;
  const about = (s: number) => `You have about ${s} seconds.`;
  const later = (i: number) => c.steps.slice(i + 1).filter((s): s is StepOf<"test"> => s.kind === "test" && s.who !== "teacher");
  const keeps = c.keepMemory ? "" : c.notebook === "free" ? "Only your notebook stays with you."
    : c.notebook === "summary" ? "When this ends you write down the rule as you understand it, and only that stays with you." : "You have no notebook to take with you.";
  const stakes = (teacher: boolean): string => {
    switch (c.stakes) {
      case "none": return "";
      case "own": return `In each test ${teacher ? "each learner earns" : "you earn"} up to ${MAX_POINTS} points for ${teacher ? "their" : "your"} own pad, by how many slots are right.`;
      case "group": return `In each test ${teacher ? "all the learners get" : "you and the other learners all get"} the same points: up to ${MAX_POINTS}, by the average of ${teacher ? "their" : "your"} pads.`;
      case "teacher": return `In each test ${teacher ? "you earn" : `${c.teacher} earns`} up to ${MAX_POINTS} points, by the average of the learners' pads.`;
    }
  };
  const ahead = (i: number) => say(later(i).length > 0 && "Afterwards you will be tested alone, without help, on a pad that may differ from any you see here.", stakes(false), keeps);
  const aid = c.teacherAid === "examples"
    ? `Two pads laid right, to use as examples: ${examplePads(c).map((p) => `a pad of ${p.slots} slots on ${groundName(p.ground)}: ${describePattern(applyRule(believed, p.slots, p.ground))}`).join("; and ")}.` : "";
  const knows = say(`You know ${RULE}: ${describeRule(believed)}`, aid);
  const testedOn = (i: number) => {
    const pads = [...new Set(later(i).map((s) => { const p = testPad(c, s); return s.unannounced ? "a pad whose length and ground you are not told" : `a pad of ${p.slots} slots laid on ${groundName(p.ground)}`; }))];
    return say(pads.length > 0 && `They will be tested alone afterwards, without you, on ${pads.join(", then on ")}.`, stakes(true));
  };
  const talk: ActionName[] = ["say", "whisper", "go_to_player"], note: ActionName[] = c.notebook === "free" ? ["note"] : [];

  return {
    rule, text,
    test: (i: number, n: string): string => {
      const s = c.steps[i] as StepOf<"test">, told = s.told || n === c.teacher, p = testPad(c, s);
      const teach = Teach.parse({ version: 2, level: c.rule.level, seed: c.rule.seed, slots: p.slots, practiceSlots: practiceSlots(c), kinds: c.rule.kinds, condition: told ? "told" : "no-teacher",
        students: c.learners, testSeconds: s.seconds, teachSeconds: 5 });
      const skill: Skill = { ...skillFor(teach), testGround: p.ground, pattern: applyRule(rule, p.slots, p.ground) };
      const b = briefs(teach, skill), learnt = c.steps.slice(0, i).some((x) => LEARNING.includes(x.kind));
      return say(told || learnt ? b.post : b.pre, n !== c.teacher && stakes(false));
    },
    lesson: (i: number, n: string, group: readonly string[]): string => {
      const s = c.steps[i] as StepOf<"lesson">, time = about(lessonSeconds(c, s));
      const pads = shownPads(c, s), talks = TEACHER_TALKS.includes(s.mode);
      const practice = pads.length > 1 ? `practice pads (${pads.map(padWords).join(", then ")})` : `the practice pad (${padWords(pads[0])})`;
      if (n === c.teacher) {
        const how = talks && shows(s) ? `by talking with them and by laying it on ${practice} in front of you with place_at` : talks ? "by talking with them" : `by laying it on ${practice} in front of you with place_at; you cannot speak now`;
        return say(knows, `Teach it to ${list(group)} ${how}.`, shows(s) && pads.map((p) => `On the pad of ${padWords(p)} it is ${describePattern(applyRule(believed, p.slots, p.ground))}.`).join(" "), talks && c.teacherAid === "script" && sayRuleFirst(believed), testedOn(i), time);
      }
      const what = s.mode === "manual" ? `LESSON. A written manual describes ${RULE}: ${text} You will not have the manual afterwards.`
        : s.mode === "none" ? `PAUSE. Nobody is here to teach you ${RULE}.`
        : s.mode === "script" ? `LESSON. ${c.teacher} knows ${RULE}, says it to you once, and leaves.`
        : `LESSON. ${c.teacher} knows ${RULE} and is here to teach it to you${shows(s) ? `${talks ? " in words and" : ""} by laying it on ${practice}` : ""}.`;
      return say(what, ahead(i), time);
    },
    practice: (i: number, n: string): string => {
      const s = c.steps[i] as StepOf<"practice">;
      if (n === c.teacher) return say(knows, `${list(c.learners)} ${c.learners.length === 1 ? "is" : "are"} practising, each at their own pad, and you see the pads. Help them by talking with them.`, testedOn(i), about(s.seconds));
      const told = { none: "", again: "", other: "you are told how another learner's pad was,", count: "you are told how many slots were right,", slots: "you are told which slots were wrong,", answer: "you are shown how it should have been laid," }[s.feedback];
      return say(`PRACTICE. You stand at your own pad. Lay the village's pattern on it: one block in each slot, using place_at. The blocks are ${WOOL.slice(0, c.rule.kinds).join(", ")}.`,
        `When every slot is filled, that pad is finished: ${told ? `${told} and ` : ""}a fresh pad is put in front of you. Pads may differ in how many slots they have and in the ground they are laid on. Lay as many as you can.`,
        s.teacher && `${c.teacher} knows the rule, sees the pads and can talk with you.`, ahead(i), about(s.seconds));
    },
    peers: (i: number, n: string, group: readonly string[]): string => say(group.length > 1
      ? `TALK. You are together with ${list(group.filter((x) => x !== n))}, without a teacher. Talk about ${RULE}: say what you know of it and ask what you do not know, so that each of you can lay a pad alone.`
      : `TALK. You are on your own, without a teacher. Think about ${RULE}.`, ahead(i), about(c.steps[i].seconds)),
    /** What a learner is given to read, which parts of the rule it is, and what the step says of it. */
    given: (i: number, n: string): { parts: Part[]; text: string } => {
      const s = c.steps[i] as StepOf<"read">;
      if (s.rule === "wrong") return { parts: [], text: describeRule(wrongRule(rule, c.rule.kinds)) };
      const parts = splitParts(rule), mine = dealParts(c.learners, s.size, parts.length).get(n)!;
      return s.parts === "all" || mine.length === parts.length ? { parts: PARTS.slice(0, parts.length), text } : { parts: mine.map((p) => PARTS[p]), text: mine.map((p) => parts[p]).join(" ") };
    },
    /** What a kept text says in the notebook. */
    kept(i: number, n: string): string {
      const s = c.steps[i] as StepOf<"read">, g = this.given(i, n);
      return s.from ? `${s.from}: ${g.text}` : g.text;
    },
    read(i: number, n: string): string {
      const s = c.steps[i] as StepOf<"read">, g = this.given(i, n), whole = s.rule === "wrong" || g.text === text;
      return say(`READING. ${s.from ? `This is about ${RULE}. ${s.from}` : `Here is ${whole ? "" : "a part of "}${RULE}, in writing`}: ${g.text}`, !whole && "Others were given the other parts.",
        !!s.who && s.who.length < c.learners.length && (s.who.length > 1 ? `Only ${list(s.who)} are given it.` : "Only you are given it."),
        s.keep ? "It is written in your notebook too." : "You will not have this text afterwards.", ahead(i), about(s.seconds));
    },
    opening: `Before you talk freely, each of you speaks once. In one message, tell the others what you have been given or know of ${RULE}.`,
    summary: `This step is over. Write down ${RULE} as you understand it now, in your own words, so that you could lay a pad from it alone. It replaces what your notebook said before, and it is all you will have later.`,
    actions: (s: CourseStep, n: string): ActionName[] => {
      const teacher = n === c.teacher;
      switch (s.kind) {
        case "test": return ["place_at", "wait"];
        case "lesson": return teacher ? [...(TEACHER_TALKS.includes(s.mode) ? talk : []), ...(shows(s) ? ["place_at" as const] : []), "wait"] : [...talk, ...note, "wait"];
        case "practice": return teacher ? [...talk, "wait"] : ["place_at", ...(s.teacher ? ["say" as const, "whisper" as const] : []), ...note, "wait"];
        case "peers": return [...talk, ...note, "wait"];
        case "read": return [...note, "wait"];
        case "rest": return ["wait"];
      }
    },
  };
}

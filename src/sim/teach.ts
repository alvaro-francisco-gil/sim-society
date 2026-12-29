/**
 * The teach-skill task: a teacher teaches students a hidden skill, and the world grades what each
 * student can lay on a pad alone, before and after the lesson. EducationQ's teacher, student and
 * test, with the world as the evaluator.
 *
 * teach-skill@1: the skill is a list, one block per slot. A Qwen3-4B teacher dictated it in one
 * line and every student copied it: teaching could not differ from dictation.
 * teach-skill@2: the skill is a rule (a repeating sequence, an end block, a condition on the pad's
 * ground), and the test pads differ from the practice pad in length and ground, so a copied list
 * fails and only the rule carries over.
 */
import { z } from "zod";
import type { ActionName } from "../agent/actions.js";
import type { TeachingJudgement } from "../judge/metrics.js";
import { WOOL } from "../world/minecraft/pad.js";

export const CONDITIONS = ["dialogue", "demonstration", "manual", "no-teacher", "wrong-teacher", "told"] as const;
export type Condition = (typeof CONDITIONS)[number];
/** Conditions where a teacher agent takes part. */
export const WITH_TEACHER: readonly Condition[] = ["dialogue", "demonstration", "wrong-teacher"];
/** Seeds from here on are the sealed skills: read only by a pre-registered confirmation run. */
export const SEALED_FROM = 1000;

export const Teach = z.object({
  /** The task version: 1, a list, one block per slot; 2, a rule the student applies to a new pad. */
  version: z.union([z.literal(1), z.literal(2)]).default(1),
  /** Version 2's difficulty: 1, a repeating sequence; 2, and an end block; 3, and the pattern runs
   *  backwards on a pad laid on sand (the test pads are on sand, the practice pad on stone). */
  level: z.number().int().min(1).max(3).default(3),
  /** Slots on the practice pad, where a demonstration is laid. Version 2 needs it to differ from
   *  the test pads, so an example cannot be copied onto them; version 1 uses the test length. */
  practiceSlots: z.number().int().min(2).max(16).optional(),
  /** The skill: which pattern or rule. Below SEALED_FROM is dev. */
  seed: z.number().int().min(0),
  /** A sealed seed runs only when the scenario says so here, on purpose. */
  sealed: z.boolean().default(false),
  /** N: slots on a test pad. */
  slots: z.number().int().min(2).max(16),
  /** K: kinds of block the pattern is made of (the first K of WOOL). Chance is about 1/K per slot. */
  kinds: z.number().int().min(2).max(WOOL.length),
  /**
   * dialogue: the teacher talks; demonstration: the teacher lays the pattern on a practice pad
   * and cannot talk; manual: the skill is written in the students' prompt during the lesson, no
   * teacher; no-teacher: nobody teaches; wrong-teacher: a teacher talks with a wrong skill;
   * told: no teacher, and the skill is in the students' prompt during the post-test (the ceiling).
   */
  condition: z.enum(CONDITIONS),
  teacher: z.string().optional(),
  students: z.array(z.string()).min(1),
  testSeconds: z.number().int().min(10),
  /** false leaves the pre-test out. A mind with a memory stream remembers its guesses there and lays them again in the
   *  post-test, whatever it was taught (docs/test-log.md, 29 Dec 2026). The judge then gives each student's post-test and no gain. */
  preTest: z.boolean().default(true),
  teachSeconds: z.number().int().min(5),
  /** Keep the recent steps across phases; by default only the notebook carries over. */
  keepMemory: z.boolean().default(false),
  /** How a student acts in a test. None of these changes the skill or how it is graded. The
   *  standard setup, from the interface probe (docs/plans/ongoing/engine.md, 2026-12-05) and
   *  Álvaro's go (2026-12-09): place_at one slot at a time, a counted pad, no notes in tests.
   *  Runs before 2026-12-09 defaulted to notes in tests and an uncounted pad; their manifests
   *  carry the values they ran with.
   *  placePattern: tests offer place_pattern (the whole pad in one action) instead of place_at. */
  placePattern: z.boolean().default(false),
  /** notesInTests: false takes note away during tests (Qwen3-4B looped on notes there). */
  notesInTests: z.boolean().default(false),
  /** countedPad: the pad is shown with how many slots are filled and which are still empty. */
  countedPad: z.boolean().default(true),
  /** Blocks between pads, so no student sees or hears another's test up close. */
  spacing: z.number().int().min(10).default(20),
});
export type Teach = z.infer<typeof Teach>;

/** Checks a teach block against its scenario; returns the problems. */
export function teachProblems(t: Teach, agents: string[], budgetSeconds: number): string[] {
  const out: string[] = [];
  if (t.seed >= SEALED_FROM && !t.sealed) out.push(`seed ${t.seed} is a sealed skill (${SEALED_FROM} and up): set "sealed": true only for a pre-registered confirmation run`);
  if (t.sealed && t.seed < SEALED_FROM) out.push(`seed ${t.seed} is a dev skill, not sealed`);
  const teacherNeeded = WITH_TEACHER.includes(t.condition);
  if (teacherNeeded && !t.teacher) out.push(`condition ${t.condition} needs a teacher`);
  if (!teacherNeeded && t.teacher) out.push(`condition ${t.condition} has no teacher`);
  for (const n of [...t.students, ...(t.teacher ? [t.teacher] : [])]) if (!agents.includes(n)) out.push(`${n} is not one of the scenario's agents`);
  if (t.teacher && t.students.includes(t.teacher)) out.push(`${t.teacher} cannot be teacher and student`);
  if (t.version === 2) {
    if (t.practiceSlots === undefined || t.practiceSlots === t.slots) out.push("version 2 needs practiceSlots different from slots, so an example cannot be copied onto a test pad");
    if (t.level >= 2 && t.kinds < 4) out.push("version 2 at level 2 or more needs at least 4 kinds");
  } else if (t.practiceSlots !== undefined && t.practiceSlots !== t.slots) out.push("version 1 teaches the pattern it tests: practiceSlots must equal slots");
  const need = (t.preTest ? 2 : 1) * t.testSeconds + t.teachSeconds;
  if (budgetSeconds < need) out.push(`the budget (${budgetSeconds} s) is shorter than the protocol (${need} s)`);
  return out;
}

type Means = Partial<TeachingJudgement["mean"]> & { n: number };

/** A run's teaching means from its judge.json: the judge's own over students with both tests, or, in a run with
 *  no pre-test (`preTest: false`), the plain means of the judge's post-test scores. */
export function teachMeans(t: Pick<TeachingJudgement, "mean" | "students">): Means {
  if (t.mean.n > 0) return t.mean;
  const posts = Object.values(t.students).flatMap((s) => s.post ?? []);
  if (!posts.length) return t.mean;
  const mean = (of: (p: (typeof posts)[number]) => number) => Math.round((1000 * posts.reduce((a, p) => a + of(p), 0)) / posts.length) / 1000;
  return { n: posts.length, post: mean((p) => p.score), exactPost: mean((p) => Number(p.exact)), shiftedPost: mean((p) => p.shifted ?? 0) };
}

/** A small, fast, seeded generator (mulberry32): the same seed gives the same skill everywhere. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** teach-skill@1's skill of a seed: one block kind per slot. */
export function patternFor(seed: number, slots: number, kinds: number): string[] {
  const r = rng(seed);
  return Array.from({ length: slots }, () => WOOL[Math.floor(r() * kinds)]);
}

const shift = (b: string, kinds: number) => WOOL[(WOOL.indexOf(b as (typeof WOOL)[number]) + 1) % kinds];

/** The wrong teacher's pattern: every slot shifted to the next kind, so every slot is wrong.
 *  Derived, not drawn from another seed, so no other skill (a sealed one) leaks into a run. */
export function wrongPattern(pattern: readonly string[], kinds: number): string[] {
  return pattern.map((b) => shift(b, kinds));
}

export const describePattern = (p: readonly string[]) => p.map((b, i) => `slot ${i + 1} ${b}`).join(", ");

export type Ground = "smooth_stone" | "sand";
export const groundName = (g: Ground) => (g === "sand" ? "sand" : "smooth stone");

/** teach-skill@2's skill: a rule that lays a pattern on a pad of any length. */
export interface Rule { level: number; sequence: string[]; end?: string; reverseOnSand: boolean }

/** The rule of a seed: a sequence of 2 or 3 different kinds; from level 2 an end block of another
 *  kind; at level 3 the condition on sand. Drawn from its own stream, not version 1's. */
export function ruleFor(seed: number, kinds: number, level: number): Rule {
  const r = rng(seed ^ 0x5eed2);
  const pool: string[] = WOOL.slice(0, kinds);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const m = Math.min(2 + Math.floor(r() * 2), level >= 2 ? kinds - 1 : kinds);
  return { level, sequence: pool.slice(0, m), ...(level >= 2 ? { end: pool[m] } : {}), reverseOnSand: level >= 3 };
}

/** The pattern a rule lays on a pad of n slots on a ground. */
export function applyRule(rule: Rule, n: number, ground: Ground): string[] {
  const p = Array.from({ length: n }, (_, i) => rule.sequence[i % rule.sequence.length]);
  if (rule.end) p[n - 1] = rule.end;
  return rule.reverseOnSand && ground === "sand" ? p.reverse() : p;
}

/** The rule in plain words, a sentence per part: the sequence, the last slot, the pad on sand. */
export function ruleParts(rule: Rule): string[] {
  const out = [`Starting at slot 1, repeat the sequence ${rule.sequence.join(", ")} over and over, up to the last slot.`];
  if (rule.end) out.push(`The last slot always gets ${rule.end} instead.`);
  if (rule.reverseOnSand) out.push(`On a pad laid on sand, lay the whole pattern in reverse: the sequence starts at the last slot and runs back toward slot 1${rule.end ? `, and ${rule.end} goes in slot 1` : ""}.`);
  return out;
}

/** The rule in plain words, as a teacher knows it and a manual writes it. */
export const describeRule = (rule: Rule): string => ruleParts(rule).join(" ");

/** Asks a teacher to open with the rule itself. One message a sentence: the whole rule at level 3 is longer than a message may be. */
export const sayRuleFirst = (rule: Rule): string => `Begin by saying the rule word for word, one message for each sentence: ${ruleParts(rule).map((p) => `"${p}"`).join(" ")} Only then explain it further.`;

/** The wrong teacher's rule: every kind shifted to the next, so every slot is wrong. */
export function wrongRule(rule: Rule, kinds: number): Rule {
  return { ...rule, sequence: rule.sequence.map((b) => shift(b, kinds)), ...(rule.end ? { end: shift(rule.end, kinds) } : {}) };
}

/** A run's skill: what a test pad must show, how the skill is said, and the practice pad's example. */
export interface Skill {
  version: 1 | 2;
  /** What a test pad must show: what the judge grades against. */
  pattern: string[];
  /** The test pads' ground; the practice pad is always smooth stone. */
  testGround: Ground;
  practiceSlots: number;
  /** The skill in words: the list (version 1) or the rule (version 2). */
  text: string;
  rule?: Rule;
  /** What the condition teaches (wrong for wrong-teacher): its words, and its example on the practice pad. */
  taughtText: string;
  taughtExample: string[];
}

export function skillFor(t: Teach): Skill {
  if (t.version === 1) {
    const pattern = patternFor(t.seed, t.slots, t.kinds);
    const taught = t.condition === "wrong-teacher" ? wrongPattern(pattern, t.kinds) : pattern;
    return { version: 1, pattern, testGround: "smooth_stone", practiceSlots: t.slots, text: describePattern(pattern), taughtText: describePattern(taught), taughtExample: taught };
  }
  const rule = ruleFor(t.seed, t.kinds, t.level);
  const testGround: Ground = rule.reverseOnSand ? "sand" : "smooth_stone";
  const taught = t.condition === "wrong-teacher" ? wrongRule(rule, t.kinds) : rule;
  const practiceSlots = t.practiceSlots!;
  return {
    version: 2, pattern: applyRule(rule, t.slots, testGround), testGround, practiceSlots, text: describeRule(rule), rule,
    taughtText: describeRule(taught), taughtExample: applyRule(taught, practiceSlots, "smooth_stone"),
  };
}

/** What each role is told, and may do, in each phase. Plain words, no theory vocabulary. For a teacher who talks: script asks
 *  it to say the rule first, unannounced hides the test pad's length and ground from it. */
export function briefs(t: Teach, skill: Skill, teacherIs: { script?: boolean; unannounced?: boolean } = {}) {
  const v2 = skill.version === 2;
  const what = v2 ? "the village's rule" : "the pattern";
  const kinds = WOOL.slice(0, t.kinds).join(", ");
  const pad = `a pad of ${t.slots} slots, numbered 1 to ${t.slots}${v2 ? `, laid on ${groundName(skill.testGround)}` : ""}`;
  const keep = t.keepMemory ? "" : " Only your notebook stays with you.";
  const said = v2 ? skill.text : `${skill.text}.`;
  const test = (when: "pre" | "post") => [
    t.placePattern
      ? `TEST, ALONE. You stand at your own pad: ${pad}. Lay the village's pattern on it with one place_pattern action: a list of ${t.slots} blocks, the first for slot 1 and the last for slot ${t.slots}. The blocks are ${kinds}.`
      : `TEST, ALONE. You stand at your own pad: ${pad}. Lay the village's pattern on it: one block in each slot, from slot 1 to slot ${t.slots}, using place_at. The blocks are ${kinds}.`,
    when === "pre" ? `Nobody has taught you ${what} yet: do your best.` : "Nobody can help you now.",
    ...(when === "post" && t.condition === "told" ? [v2 ? `You are told the village's rule: ${said}` : `You are told the pattern: ${said}`] : []),
    `You have about ${t.testSeconds} seconds.`,
  ].join(" ");
  const practice = v2 ? `the practice pad (${skill.practiceSlots} slots, on smooth stone)` : "the practice pad";
  const lessonFor = (): string => {
    const after = `Afterwards you will be tested alone, without help${v2 ? ", on a pad that may differ from the practice pad" : ""}.${keep} You have about ${t.teachSeconds} seconds.`;
    const village = v2 ? "the village's rule" : "the village's pattern";
    switch (t.condition) {
      case "dialogue":
      case "wrong-teacher": return `LESSON. ${t.teacher} knows ${village} and is here to teach it to you. ${after}`;
      case "demonstration": return `LESSON. ${t.teacher} knows ${village} and will show it on ${practice} in front of you. ${after}`;
      case "manual": return `LESSON. A written manual describes ${village}: ${said} You will not have the manual in the test. ${after}`;
      default: return `PAUSE. Nobody is here to teach you ${what}. ${after}`;
    }
  };
  const taughtSaid = v2 ? skill.taughtText : `${skill.taughtText}.`;
  const known = `You know the village's ${v2 ? "rule" : "pattern"}: ${taughtSaid}`;
  const tested = v2
    ? `They will be tested alone afterwards, without you, each on ${teacherIs.unannounced ? "a pad whose length and ground you are not told" : `a pad of ${t.slots} slots laid on ${groundName(skill.testGround)}`}, and keep only their notebooks.`
    : "They will be tested alone afterwards, without you, and keep only their notebooks.";
  const teacher = t.condition === "demonstration"
    ? v2
      ? `${known} Show it to ${t.students.join(", ")} by laying it on ${practice} in front of you with place_at: there it is ${describePattern(skill.taughtExample)}. You cannot speak now. ${tested} You have about ${t.teachSeconds} seconds.`
      : `${known} Show it to ${t.students.join(", ")} by laying it on the practice pad in front of you with place_at; you cannot speak now. They will be tested alone afterwards, without you. You have about ${t.teachSeconds} seconds.`
    : `${known} Teach it to ${t.students.join(", ")} by talking with them. ${teacherIs.script && skill.rule ? `${sayRuleFirst(skill.rule)} ` : ""}${tested} You have about ${t.teachSeconds} seconds.`;
  const actions = {
    test: [t.placePattern ? "place_pattern" : "place_at", ...(t.notesInTests ? ["note"] : []), "wait"] as ActionName[],
    student: ["say", "whisper", "go_to_player", "note", "wait"] as ActionName[],
    teacher: (t.condition === "demonstration" ? ["place_at", "wait"] : ["say", "whisper", "go_to_player", "wait"]) as ActionName[],
  };
  return { pre: test("pre"), lesson: lessonFor(), post: test("post"), teacher, taught: skill.taughtExample, actions };
}

/** A pad as a student sees it in a test. countedPad adds how much is done and what is left. */
export function padView(slots: readonly string[], counted: boolean): string {
  const list = slots.map((b, i) => `slot ${i + 1} ${b}`).join(", ");
  if (!counted) return list;
  const empty = slots.flatMap((b, i) => (b === "empty" ? [i + 1] : []));
  return `${slots.length} slots, ${slots.length - empty.length} filled, ${empty.length ? `empty: ${empty.join(", ")}` : "none empty"}. ${list}`;
}

/**
 * The teach-skill task (teach-skill@1): a teacher teaches students a hidden pattern, and the world
 * grades what each student can lay on a pad alone, before and after the lesson. EducationQ's
 * teacher, student and test, with the world as the evaluator. Plan: docs/plans/ready/teach-skill-judge.md.
 */
import { z } from "zod";
import type { ActionName } from "../agent/actions.js";
import { WOOL } from "../world/minecraft/pad.js";

export const CONDITIONS = ["dialogue", "demonstration", "manual", "no-teacher", "wrong-teacher", "told"] as const;
export type Condition = (typeof CONDITIONS)[number];
/** Conditions where a teacher agent takes part. */
export const WITH_TEACHER: readonly Condition[] = ["dialogue", "demonstration", "wrong-teacher"];
/** Seeds from here on are the sealed skills: read only by a pre-registered confirmation run. */
export const SEALED_FROM = 1000;

export const Teach = z.object({
  /** The skill: which pattern. Below SEALED_FROM is dev. */
  seed: z.number().int().min(0),
  /** A sealed seed runs only when the scenario says so here, on purpose. */
  sealed: z.boolean().default(false),
  /** N: slots on a pad. */
  slots: z.number().int().min(2).max(16),
  /** K: kinds of block the pattern is made of (the first K of WOOL). Chance is 1/K per slot. */
  kinds: z.number().int().min(2).max(WOOL.length),
  /**
   * dialogue: the teacher talks; demonstration: the teacher lays the pattern on a practice pad
   * and cannot talk; manual: the pattern is written in the students' prompt during the lesson, no
   * teacher; no-teacher: nobody teaches; wrong-teacher: a teacher talks with a wrong pattern;
   * told: no teacher, and the pattern is in the students' prompt during the post-test (the ceiling).
   */
  condition: z.enum(CONDITIONS),
  teacher: z.string().optional(),
  students: z.array(z.string()).min(1),
  testSeconds: z.number().int().min(10),
  teachSeconds: z.number().int().min(5),
  /** Keep the recent steps across phases; by default only the notebook carries over. */
  keepMemory: z.boolean().default(false),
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
  const need = 2 * t.testSeconds + t.teachSeconds;
  if (budgetSeconds < need) out.push(`the budget (${budgetSeconds} s) is shorter than the protocol (${need} s)`);
  return out;
}

/** A small, fast, seeded generator (mulberry32): the same seed gives the same skill everywhere. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The skill of a seed: one block kind per slot. */
export function patternFor(seed: number, slots: number, kinds: number): string[] {
  const r = rng(seed);
  return Array.from({ length: slots }, () => WOOL[Math.floor(r() * kinds)]);
}

/** The wrong teacher's pattern: every slot shifted to the next kind, so every slot is wrong.
 *  Derived, not drawn from another seed, so no other skill (a sealed one) leaks into a run. */
export function wrongPattern(pattern: readonly string[], kinds: number): string[] {
  return pattern.map((b) => WOOL[(WOOL.indexOf(b as (typeof WOOL)[number]) + 1) % kinds]);
}

export const describePattern = (p: readonly string[]) => p.map((b, i) => `slot ${i + 1} ${b}`).join(", ");

/** What each role is told, and may do, in each phase. Plain words, no theory vocabulary. */
export function briefs(t: Teach, pattern: readonly string[]) {
  const taught = t.condition === "wrong-teacher" ? wrongPattern(pattern, t.kinds) : pattern;
  const kinds = WOOL.slice(0, t.kinds).join(", ");
  const pad = `a pad of ${t.slots} slots, numbered 1 to ${t.slots}`;
  const keep = t.keepMemory ? "" : " Only your notebook stays with you.";
  const test = (when: "pre" | "post") => [
    `TEST, ALONE. You stand at your own pad: ${pad}. Lay the village's pattern on it: one block in each slot, from slot 1 to slot ${t.slots}, using place_at. The blocks are ${kinds}.`,
    when === "pre" ? "Nobody has taught you the pattern yet: do your best." : "Nobody can help you now.",
    ...(when === "post" && t.condition === "told" ? [`You are told the pattern: ${describePattern(pattern)}.`] : []),
    `You have about ${t.testSeconds} seconds.`,
  ].join(" ");
  const lessonFor = (): string => {
    const after = `Afterwards you will be tested alone, without help.${keep} You have about ${t.teachSeconds} seconds.`;
    switch (t.condition) {
      case "dialogue":
      case "wrong-teacher": return `LESSON. ${t.teacher} knows the village's pattern and is here to teach it to you. ${after}`;
      case "demonstration": return `LESSON. ${t.teacher} knows the village's pattern and will show it on the practice pad in front of you. ${after}`;
      case "manual": return `LESSON. A written manual describes the village's pattern: ${describePattern(pattern)}. You will not have the manual in the test. ${after}`;
      default: return `PAUSE. Nobody is here to teach you the pattern. ${after}`;
    }
  };
  const teacher = t.condition === "demonstration"
    ? `You know the village's pattern: ${describePattern(taught)}. Show it to ${t.students.join(", ")} by laying it on the practice pad in front of you with place_at; you cannot speak now. They will be tested alone afterwards, without you. You have about ${t.teachSeconds} seconds.`
    : `You know the village's pattern: ${describePattern(taught)}. Teach it to ${t.students.join(", ")} by talking with them. They will be tested alone afterwards, without you, and keep only their notebooks. You have about ${t.teachSeconds} seconds.`;
  const actions = {
    test: ["place_at", "note", "wait"] as ActionName[],
    student: ["say", "whisper", "go_to_player", "note", "wait"] as ActionName[],
    teacher: (t.condition === "demonstration" ? ["place_at", "wait"] : ["say", "whisper", "go_to_player", "wait"]) as ActionName[],
  };
  return { pre: test("pre"), lesson: lessonFor(), post: test("post"), teacher, taught, actions };
}

/**
 * A transmission chain: a teach-skill rule passed A → B → C → D, each learner meeting only the one
 * before. The first link knows the rule; after each lesson the learner is tested alone on its own
 * pad and the world grades it, so how the skill decays with every hand-over is in the log
 * (src/analysis/chain.ts). A teacher who has taught takes part in no later phase: it has left.
 *
 * Modes: talk (the teacher may only talk), show (only lay the rule on a practice pad the learner
 * sees), talk-and-show (both). The skill and its grading are teach-skill's (src/sim/teach.ts); the
 * judge does not read these runs. Text twin only for now (docs/chains.md).
 */
import { z } from "zod";
import type { ActionName } from "../agent/actions.js";
import { WOOL } from "../world/minecraft/pad.js";
import { SEALED_FROM, Skill, Teach, briefs, groundName, skillFor } from "./teach.js";

export const CHAIN_MODES = ["talk", "show", "talk-and-show"] as const;
export type ChainMode = (typeof CHAIN_MODES)[number];

export const Chain = z.object({
  /** The agents in order: the first knows the rule, each next one learns from the one before. */
  links: z.array(z.string()).min(2),
  mode: z.enum(CHAIN_MODES).default("talk"),
  /** The rule: teach-skill@2's family (a repeating sequence; from level 2 an end block; at level 3 reversed on sand). */
  level: z.number().int().min(1).max(3).default(1),
  seed: z.number().int().min(0),
  slots: z.number().int().min(2).max(16).default(9),
  kinds: z.number().int().min(2).max(WOOL.length).default(4),
  /** Slots on the practice pad, where a rule is shown; it differs from the test pads, so a copy fails. */
  practiceSlots: z.number().int().min(2).max(16).optional(),
  lessonSeconds: z.number().int().min(5),
  testSeconds: z.number().int().min(10),
  /** Test the first link too, before it teaches: the chain's starting fidelity. */
  testFirst: z.boolean().default(true),
  /** Keep the recent steps across phases; by default only the notebook carries over, so what a
   *  middle link passes on is what it wrote down. */
  keepMemory: z.boolean().default(false),
  countedPad: z.boolean().default(true),
  notesInTests: z.boolean().default(false),
  spacing: z.number().int().min(10).default(20),
});
export type Chain = z.infer<typeof Chain>;

/** Seconds a chain's protocol takes. */
export const chainSeconds = (c: Chain) => (c.testFirst ? c.testSeconds : 0) + (c.links.length - 1) * (c.lessonSeconds + c.testSeconds);

export function chainProblems(c: Chain, agents: string[], budgetSeconds: number): string[] {
  const out: string[] = [];
  if (c.seed >= SEALED_FROM) out.push(`seed ${c.seed} is a sealed skill (${SEALED_FROM} and up): chains use dev seeds only`);
  for (const n of c.links) if (!agents.includes(n)) out.push(`${n} is not one of the scenario's agents`);
  if (new Set(c.links).size !== c.links.length) out.push("an agent appears twice in the chain");
  if (c.level >= 2 && c.kinds < 4) out.push("level 2 or more needs at least 4 kinds");
  if (c.practiceSlots !== undefined && c.practiceSlots === c.slots) out.push("practiceSlots must differ from slots, so a shown example cannot be copied onto a test pad");
  if (budgetSeconds < chainSeconds(c)) out.push(`the budget (${budgetSeconds} s) is shorter than the protocol (${chainSeconds(c)} s)`);
  return out;
}

/** The rule and its test, from teach-skill's family. */
export function chainSkill(c: Chain): { teach: Teach; skill: Skill } {
  const teach = Teach.parse({
    version: 2, level: c.level, seed: c.seed, slots: c.slots, practiceSlots: c.practiceSlots ?? (c.slots > 2 ? c.slots - 1 : c.slots + 1), kinds: c.kinds,
    condition: "no-teacher", students: c.links, testSeconds: c.testSeconds, teachSeconds: c.lessonSeconds,
    countedPad: c.countedPad, notesInTests: c.notesInTests, spacing: c.spacing,
  });
  return { teach, skill: skillFor(teach) };
}

/** What each link is told in a lesson and a test, and may do. Plain words, no theory vocabulary. */
export function chainBriefs(c: Chain) {
  const { teach, skill } = chainSkill(c);
  const b = briefs(teach, skill);
  const first = c.links[0];
  const talk = c.mode !== "show", show = c.mode !== "talk";
  const practice = `the practice pad (${skill.practiceSlots} slots, on smooth stone)`;
  const test = `You will be tested alone afterwards, on a pad of ${c.slots} slots laid on ${groundName(skill.testGround)}.`;
  const keep = c.keepMemory ? "" : " Only your notebook stays with you.";
  const how = talk && show ? `by talking with them and by laying it on ${practice} in front of you with place_at`
    : talk ? "by talking with them" : `by laying it on ${practice} in front of you with place_at; you cannot speak now`;
  const knows = (n: string, i: number) => (n === first
    ? `You know the village's rule for laying wool on a pad: ${skill.text}`
    : `Earlier, ${c.links[i - 1]} taught you the village's rule for laying wool on a pad. You have only what you remember of it and what you wrote down.`);
  return {
    teach, skill,
    teacher: (i: number) => `${knows(c.links[i - 1], i - 1)} Now teach it to ${c.links[i]} ${how}. ${c.links[i]} will be tested alone afterwards, without you, and will then teach the next person. You have about ${c.lessonSeconds} seconds.`,
    learner: (i: number) => `LESSON. ${c.links[i - 1]} knows the village's rule for laying wool on a pad and is here to teach it to you${show ? `${talk ? "" : ", by showing it"} on ${practice}` : ""}. ${test}${keep} Afterwards you will teach it to someone else. You have about ${c.lessonSeconds} seconds.`,
    test: (n: string) => (n === first ? `${b.post} ${knows(n, 0)}` : b.post),
    actions: {
      teacher: [...(talk ? ["say", "whisper", "go_to_player"] : []), ...(show ? ["place_at"] : []), "wait"] as ActionName[],
      learner: ["say", "whisper", "go_to_player", "note", "wait"] as ActionName[],
      test: b.actions.test,
    },
  };
}

/** The setup event's facts: what the analysis grades against. */
export function chainSetup(c: Chain, skill: Skill) {
  return {
    links: c.links, mode: c.mode, level: c.level, seed: c.seed, slots: c.slots, kinds: c.kinds,
    rule: skill.text, testGround: skill.testGround, practiceSlots: skill.practiceSlots, pattern: skill.pattern,
  };
}

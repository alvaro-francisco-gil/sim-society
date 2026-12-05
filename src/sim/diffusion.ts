/**
 * The spread of a skill from one holder: one agent among many knows a teach-skill rule; nobody is a
 * teacher and anyone may talk; at the end every agent, the holder too, is tested alone on its own
 * pad, and the world grades what each lays. Who learned, and through whom (src/analysis/diffusion.ts).
 * The skill and its grading are teach-skill's (src/sim/teach.ts); the judge does not read these runs.
 */
import { z } from "zod";
import type { ActionName } from "../agent/actions.js";
import { WOOL } from "../world/minecraft/pad.js";
import { SEALED_FROM, Skill, Teach, briefs, skillFor } from "./teach.js";

export const Diffusion = z.object({
  /** The rule: teach-skill@2's family (a repeating sequence; from level 2 an end block; at level 3 reversed on sand). */
  level: z.number().int().min(1).max(3).default(1),
  seed: z.number().int().min(0),
  slots: z.number().int().min(2).max(16).default(9),
  kinds: z.number().int().min(2).max(WOOL.length).default(4),
  /** The one agent who knows the rule. */
  holder: z.string(),
  /** Time everyone spends together before the tests. */
  mingleSeconds: z.number().int().min(5),
  testSeconds: z.number().int().min(10),
  /** As teach-skill's options: a counted pad, no notes in the test, the whole pad in one action. */
  countedPad: z.boolean().default(true),
  notesInTests: z.boolean().default(false),
  placePattern: z.boolean().default(false),
  spacing: z.number().int().min(10).default(20),
  /** Each agent starts the mingle at its own home, this many blocks from the next, on a grid around the
   *  centre. With hearing by distance, it is what makes distance matter. Absent: placed together. */
  homeSpacing: z.number().int().min(1).optional(),
});
export type Diffusion = z.infer<typeof Diffusion>;

/** The homes of n agents, homeSpacing apart on a square grid centred on the placement centre (dx, dz). */
export function homes(n: number, spacing: number): { dx: number; dz: number }[] {
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => ({ dx: ((i % cols) - (cols - 1) / 2) * spacing, dz: (Math.floor(i / cols) - (rows - 1) / 2) * spacing }));
}

export function diffusionProblems(d: Diffusion, agents: string[], budgetSeconds: number): string[] {
  const out: string[] = [];
  if (d.seed >= SEALED_FROM) out.push(`seed ${d.seed} is a sealed skill (${SEALED_FROM} and up): diffusion runs use dev seeds only`);
  if (!agents.includes(d.holder)) out.push(`${d.holder} is not one of the scenario's agents`);
  if (agents.length < 2) out.push("a spread needs at least two agents");
  if (d.level >= 2 && d.kinds < 4) out.push("level 2 or more needs at least 4 kinds");
  if (budgetSeconds < d.mingleSeconds + d.testSeconds) out.push(`the budget (${budgetSeconds} s) is shorter than the protocol (${d.mingleSeconds + d.testSeconds} s)`);
  return out;
}

/** The rule and its test, from teach-skill's family: every agent is a student, the post-test is everyone's. */
export function diffusionSkill(d: Diffusion, agents: string[]): { teach: Teach; skill: Skill } {
  const teach = Teach.parse({
    version: 2, level: d.level, seed: d.seed, slots: d.slots, practiceSlots: d.slots > 2 ? d.slots - 1 : d.slots + 1, kinds: d.kinds,
    condition: "no-teacher", students: agents, testSeconds: d.testSeconds, teachSeconds: d.mingleSeconds,
    countedPad: d.countedPad, notesInTests: d.notesInTests, placePattern: d.placePattern, spacing: d.spacing,
  });
  return { teach, skill: skillFor(teach) };
}

/** What each agent is told: the holder knows the rule; the others know a test is coming. Plain words. */
export function diffusionBriefs(d: Diffusion, agents: string[]) {
  const { teach, skill } = diffusionSkill(d, agents);
  const b = briefs(teach, skill);
  const later = `Later, everyone in the village will be tested alone on laying the village's rule on a pad of ${d.slots} slots, without help. Only your notebook stays with you. You have about ${d.mingleSeconds} seconds before the tests.`;
  return {
    teach, skill,
    holder: `You know the village's rule for laying wool on a pad: ${skill.text} ${later}`,
    other: `Some people in the village may know the village's rule for laying wool on a pad. ${later}`,
    test: b.post,
    actions: { mingle: ["say", "whisper", "go_to_player", "note", "wait"] as ActionName[], test: b.actions.test },
  };
}

/** The setup event's facts: what the analysis grades against and whom it starts from. */
export function diffusionSetup(d: Diffusion, agents: string[], skill: Skill) {
  return {
    holder: d.holder, agents, level: d.level, seed: d.seed, slots: d.slots, kinds: d.kinds,
    rule: skill.text, sequence: skill.rule!.sequence, ...(skill.rule!.end ? { end: skill.rule!.end } : {}),
    testGround: skill.testGround, pattern: skill.pattern,
  };
}

/** The colour words of the wool kinds, as people say them ("red", not "red_wool"). */
export const colour = (block: string) => block.replace(/_wool$/, "").replace(/_/g, " ");

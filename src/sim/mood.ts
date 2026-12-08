/**
 * Mood and energy as state: every agent reports its energy out of turn, every so often (a survey
 * probe, src/sim/probes.ts, with the reserved id "mood"), and with `visible` the agents near it see
 * how it looks ("Ana (3 m, looks tired)"), from its last report. Whether reported mood moves toward
 * that of the agents nearby is read from the log (src/analysis/mood.ts): contagion measured, not assumed.
 * Not read by the judge.
 */
import { z } from "zod";
import type { Probe } from "./probes.js";

export const MOOD_PROBE_ID = "mood";

export const Mood = z.object({
  /** Asked every so many seconds (at an agent's first step after each), from the first. */
  every: z.number().min(5).default(30),
  /** Asked at the start too, so the first change has a starting point. */
  atStart: z.boolean().default(true),
  question: z.string().min(5).default("How much energy and good mood do you have right now?"),
  /** Others within sight see each agent's last report as how it looks. */
  visible: z.boolean().default(false),
  /** Who reports; every agent when absent. */
  agents: z.array(z.string()).optional(),
});
export type Mood = z.infer<typeof Mood>;

export function moodProblems(_m: Mood, probeIds: string[]): string[] {
  return probeIds.includes(MOOD_PROBE_ID) ? [`a probe may not use the id "${MOOD_PROBE_ID}": mood reports use it`] : [];
}

/** The mood block as the survey probe that asks it (1 to 5). */
export function moodProbe(m: Mood): Probe {
  return { id: MOOD_PROBE_ID, question: m.question, answer: "scale", at: m.atStart ? [0] : [], every: m.every, afterPhases: [], ...(m.agents ? { agents: m.agents } : {}) };
}

/** How a report looks to others. Plain words. */
export function demeanour(v: number): string {
  return ["looks exhausted", "looks tired", "looks calm", "looks lively", "looks full of energy"][Math.min(5, Math.max(1, Math.round(v))) - 1];
}

/** Every agent's reports, so others see the last one made strictly before now: two agents acting at
 *  the same virtual moment see the same thing whatever order their calls finish in (branch replay). */
export class Demeanours {
  private reports = new Map<string, { t: number; v: number }[]>();
  report(agent: string, t: number, v: number): void {
    const r = this.reports.get(agent) ?? [];
    r.push({ t, v });
    this.reports.set(agent, r);
  }
  look(agent: string, now: number): string | undefined {
    const r = this.reports.get(agent);
    const last = r?.filter((x) => x.t < now).at(-1);
    return last ? demeanour(last.v) : undefined;
  }
}

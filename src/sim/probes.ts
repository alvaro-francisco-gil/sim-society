/**
 * Survey probes: a short question each agent answers out of turn, at set times or after a phase
 * (a night, a lesson). Nobody else sees the answer and it costs no step: the agent's own prompt and
 * recent steps, one question, a structured answer (yes or no, or 1 to 5) with a reason. Answers are
 * a self-report beside what agents do; where the two disagree is itself worth reading.
 *
 * Written per run as `probe` events and `probes.csv`, together with every press of the name tag's
 * button (`press`), the other self-report. Not read by the judge.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const Probe = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  question: z.string().min(5),
  answer: z.enum(["yes-no", "scale"]),
  /** Seconds since the run started: asked at an agent's first step from then on. */
  at: z.array(z.number().min(0)).default([]),
  /** Asked again every so many seconds, from the first: at an agent's first step after each. */
  every: z.number().min(5).optional(),
  /** Asked when these phases end, e.g. "lesson", "night-1", "day-2". */
  afterPhases: z.array(z.string()).default([]),
  /** Who is asked; every agent when absent. */
  agents: z.array(z.string()).optional(),
});
export type Probe = z.infer<typeof Probe>;

/** The times (ms since the run's start) at which a probe falls due, up to the budget. */
export function probeTimes(p: Probe, budgetMs: number): number[] {
  const out = p.at.map((s) => s * 1000);
  if (p.every) for (let t = p.every * 1000; t < budgetMs; t += p.every * 1000) out.push(t);
  return [...new Set(out)].filter((t) => t < budgetMs).sort((a, b) => a - b);
}

export interface SelfReport {
  t: number; agent: string; kind: "probe" | "press";
  probe?: string; trigger?: string; answer?: string | number; why?: string; error?: string;
}

const cell = (v: unknown): string => {
  const s = v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** probes.csv: one row per answer and per button press, in time order. */
export function writeSelfReports(dir: string, rows: SelfReport[]): void {
  const cols: (keyof SelfReport)[] = ["t", "agent", "kind", "probe", "trigger", "answer", "why", "error"];
  const lines = [cols.join(","), ...[...rows].sort((a, b) => a.t - b.t).map((r) => cols.map((c) => cell(r[c])).join(","))];
  writeFileSync(join(dir, "probes.csv"), lines.join("\n") + "\n");
}

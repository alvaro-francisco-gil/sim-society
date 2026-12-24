/**
 * What each student can lay alone in a run's exams (src/sim/exam.ts), graded from the pads as the judge grades a
 * teach-skill test, how far apart students and teammates are, and who told whom something carrying the rule: a message
 * naming two or more of its colours (carriesRule), so a wrong retelling counts too. Not the judge.
 */
import { type TestScore, scoreTest, shiftedChance } from "../judge/metrics.js";
import { colour } from "../sim/diffusion.js";
import type { RunEvent } from "../sim/log.js";
import { carriesRule } from "./diffusion.js";
import { messagesOf } from "./rhythm.js";

export interface ExamGroup { n: number; score: number; exact: number; shifted: number; /** Standard deviation of the strict scores. */ spread: number }
export interface ExamAnalysis {
  rule: string; level: number; seed: number; slots: number; kinds: number;
  /** What a student who guesses scores, strict and shifted. */
  chance: number; shiftedChance: number;
  holders: string[];
  /** The exams held, in order: "before", "day-1", "after". */
  exams: string[];
  /** Per student: its score in each exam, the last exam's less the "before" one's, and whom it first heard the rule from. */
  students: Record<string, { team?: string; holder?: true; /** A person in the run: shown, and left out of the means. */ human?: true; exams: Record<string, TestScore>; gain?: number; heardFrom?: { from: string; at: number; phase: string } }>;
  /** Per exam, the agents tested who do not hold the rule; withinTeams: the mean over teams of two or more of their own spread. */
  means: Record<string, ExamGroup & { withinTeams?: number; teams?: Record<string, ExamGroup> }>;
  /** The mean gain of the students with both a "before" exam and a later one. */
  gain?: number;
  /** Each message carrying the rule: from whom, who heard it, when. */
  told: { from: string; to: string[]; at: number; phase: string; via: "say" | "whisper" }[];
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const spread = (xs: readonly number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
const group = (s: readonly TestScore[]): ExamGroup => ({
  n: s.length, score: round3(mean(s.map((x) => x.score))), exact: round3(mean(s.map((x) => Number(x.exact)))),
  shifted: round3(mean(s.map((x) => x.shifted ?? 0))), spread: round3(spread(s.map((x) => x.score))),
});

export function analyzeExam(events: RunEvent[]): ExamAnalysis | undefined {
  const setup = events.find((e) => e.type === "world" && e.exam === "setup");
  if (!setup) return undefined;
  const pattern = setup.pattern as string[], holders = setup.holders as string[], kinds = Number(setup.kinds);
  const teams = (events.find((e) => e.type === "world" && e.project === "teams")?.teams ?? []) as { name: string; members: string[] }[];
  const teamOf = (n: string) => teams.find((t) => t.members.includes(n))?.name;
  const students: ExamAnalysis["students"] = {}, exams: string[] = [];
  const people = new Set(events.filter((e) => e.type === "join" && e.human).map((e) => e.agent));
  for (const n of setup.students as string[]) students[n] = { ...(teamOf(n) ? { team: teamOf(n) } : {}), ...(holders.includes(n) ? { holder: true as const } : {}), ...(people.has(n) ? { human: true as const } : {}), exams: {} };
  for (const e of events) if (e.type === "world" && e.exam === "pad" && e.agent && students[e.agent]) {
    const which = String(e.which);
    if (!exams.includes(which)) exams.push(which);
    students[e.agent].exams[which] = scoreTest(pattern, e.pad as string[]);
  }

  const colours = [...new Set([...(setup.sequence as string[]), ...(setup.end ? [String(setup.end)] : [])])].map(colour);
  const phases = events.filter((e) => e.type === "phase");
  const phaseAt = (t: number) => String(phases.findLast((p) => p.t <= t)?.name ?? "");
  const everyone = events.filter((e) => e.type === "join" && e.agent).map((e) => e.agent!);
  const told = messagesOf(events).filter((m) => carriesRule(m.text, colours)).map((m): ExamAnalysis["told"][number] => ({
    from: m.agent, to: m.private ? [m.to!] : m.heard ?? everyone.filter((n) => n !== m.agent), at: m.t, phase: phaseAt(m.t), via: m.private ? "whisper" : "say",
  }));
  for (const [n, s] of Object.entries(students)) {
    const first = s.holder ? undefined : told.find((m) => m.to.includes(n));
    if (first) s.heardFrom = { from: first.from, at: first.at, phase: first.phase };
    const last = s.exams[exams.at(-1) ?? ""];
    if (exams.length > 1 && s.exams.before && last) s.gain = round3(last.score - s.exams.before.score);
  }

  const learners = Object.values(students).filter((s) => !s.holder && !s.human);
  const means: ExamAnalysis["means"] = {};
  for (const x of exams) {
    const took = learners.filter((s) => s.exams[x]);
    if (!took.length) continue;
    const names = [...new Set(took.flatMap((s) => s.team ?? []))];
    const byTeam = Object.fromEntries(names.map((t) => [t, group(took.filter((s) => s.team === t).map((s) => s.exams[x]))]));
    const shared = Object.values(byTeam).filter((g) => g.n > 1);
    means[x] = { ...group(took.map((s) => s.exams[x])), ...(shared.length ? { withinTeams: round3(mean(shared.map((g) => g.spread))) } : {}), ...(names.length ? { teams: byTeam } : {}) };
  }
  const gains = learners.flatMap((s) => s.gain ?? []);
  return {
    rule: String(setup.rule), level: Number(setup.level), seed: Number(setup.seed), slots: pattern.length, kinds,
    chance: round3(1 / kinds), shiftedChance: shiftedChance(pattern, setup.blocks as string[]),
    holders, exams, students, means, ...(gains.length ? { gain: round3(mean(gains)) } : {}), told,
  };
}

/** The exams in lines, for `pnpm sim arrivals`. */
export function examLines(events: RunEvent[]): string[] {
  const x = analyzeExam(events);
  if (!x) return [];
  const f = (n: number) => n.toFixed(2);
  const row = (label: string, text: string) => `${label.padEnd(12)}  ${text}`;
  const edges = new Map<string, number>();
  for (const m of x.told) for (const to of m.to) edges.set(`${m.from}>${to}`, (edges.get(`${m.from}>${to}`) ?? 0) + 1);
  return [
    "", row("exam", `level ${x.level}, seed ${x.seed}: ${x.rule}`),
    row("", `a guess scores ${f(x.chance)} (shifted ${f(x.shiftedChance)}); told the rule: ${x.holders.join(", ") || "nobody"}`),
    ...Object.entries(x.means).map(([w, m]) => row(w, `score ${f(m.score)}, exact ${f(m.exact)}, shifted ${f(m.shifted)}, spread ${f(m.spread)}${m.withinTeams !== undefined ? ` (within teams ${f(m.withinTeams)})` : ""}, ${m.n} students`)),
    ...(x.gain !== undefined ? [row("gain", f(x.gain))] : []),
    ...Object.entries(x.students).map(([n, s]) => row(n, `${s.human ? "a person, " : ""}${s.team ? `${s.team}, ` : ""}${x.exams.flatMap((w) => (s.exams[w] ? [`${w} ${f(s.exams[w].score)}${s.exams[w].exact ? " exact" : ""}`] : [])).join(", ")}${s.holder ? "; holds the rule" : s.heardFrom ? `; first heard of it from ${s.heardFrom.from} (${s.heardFrom.phase})` : "; heard nothing of it"}`)),
    row("told", [...edges].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ") || "nobody told anyone two of the rule's colours"),
  ];
}

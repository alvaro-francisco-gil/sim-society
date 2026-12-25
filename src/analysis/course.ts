/**
 * A course's tests and practice (src/sim/course.ts), graded from the run's log as the judge grades a
 * teach-skill test, and taken apart: which part of the rule each pad shows, which partial rule it is closest
 * to, whether learners who missed made the same mistake, and where the rule was lost on its way from the
 * teacher's words to the notebooks (src/analysis/course-trace.ts). Not the judge. Docs: docs/course.md.
 */
import { scoreTest } from "../judge/metrics.js";
import { PARTS, Part } from "../sim/course.js";
import type { RunEvent } from "../sim/log.js";
import { Ground, Rule, applyRule, rng, wrongRule } from "../sim/teach.js";
import { WOOL } from "../world/minecraft/pad.js";
import { TeacherTrace, Trace, traceTeacher, traceText } from "./course-trace.js";

/** sequence: the share of its slots right, read in the direction the pad was laid; last: the end block in the
 *  last slot of that direction; direction: laid the way the ground asks. Absent when the rule has no such part. */
export interface PadParts { sequence: number; last?: boolean; direction?: boolean }
export const PARTIALS = ["whole", "not reversed", "no end block", "end block in the cycle", "practice pad copied", "wrong order"] as const;
export type Partial = (typeof PARTIALS)[number] | "none";

export interface TestedPad extends PadParts { agent: string; score: number; exact: boolean; shifted: number; closest: Partial; pad: string[]; notebook: string[]; trace: Trace; /** The mean over the parts it was never given to read, where parts were dealt. */ notGiven?: number; /** After a lesson by a wrong teacher: the share of the pad as that teacher's rule lays it. */ asWrong?: number }
export interface TestMeans { n: number; score: number; exact: number; shifted: number; sequence: number; last?: number; direction?: number; notGiven?: number; asWrong?: number }
export interface CourseTest {
  test: string; slots: number; ground: string;
  learners: TestedPad[];
  /** The learners' means; absent when only the teacher was tested. */
  mean?: TestMeans;
  /** The teacher on the same pad, told the rule. */
  teacher?: TestedPad;
  /** Of the learners not exact, how many laid the very same pad as another of them (they learned the same wrong thing). */
  missed: { n: number; same: number; share?: number };
  /** What guessing scores, and what each partial rule scores by itself on this pad. */
  chance: Omit<TestMeans, "n" | "notGiven" | "asWrong">;
  partials: Record<string, number>;
  points?: Record<string, number>;
}
export interface CourseAnalysis {
  seed: number; level: number; rule: string;
  /** Kinds of block in the sequence, 2 or 3: a partial rule scores more with 2. */
  colours: number;
  tests: CourseTest[];
  /** Per practice step and learner: finished pads, and the best, first and last of their strict scores. */
  practice: { step: string; agent: string; attempts: number; /** After a wrong lesson or text: finished pads laid wholly as it says. */ asWrong?: number; best?: number; first?: number; last?: number }[];
  /** What the teacher said of the rule, per phase it spoke in. */
  teacher: ({ phase: string } & TeacherTrace)[];
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const matches = (a: readonly string[], b: readonly string[]) => a.filter((x, i) => b[i] === x).length;

/** What of the rule a pad shows. The direction is the one the pad matches better; a tie shows none. */
export function padParts(rule: Rule, ground: Ground, pad: readonly string[]): PadParts {
  const n = pad.length, forward = applyRule({ ...rule, reverseOnSand: false }, n, ground);
  const f = matches(forward, pad), r = matches([...forward].reverse(), pad);
  const reversed = rule.reverseOnSand && r > f;
  const read = reversed ? [...pad].reverse() : [...pad], slots = rule.end ? n - 1 : n;
  return {
    sequence: round3(matches(forward.slice(0, slots), read) / slots),
    ...(rule.end ? { last: read[n - 1] === rule.end } : {}),
    ...(rule.reverseOnSand ? { direction: f !== r && reversed === (ground === "sand") } : {}),
  };
}

const orders = (xs: string[]): string[][] => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((o) => [x, ...o])));

/** The pads a learner holding only part of the rule would lay: for each way of falling short, first the pad with
 *  that one fault, then the same in the other direction. Ways that change nothing on this pad are left out. */
export function partialPads(rule: Rule, n: number, ground: Ground, practiceSlots: number): Map<Partial, string[][]> {
  const right = applyRule(rule, n, ground), key = right.join();
  const both = (r: Rule) => { const p = applyRule(r, n, ground); return rule.reverseOnSand ? [p, [...p].reverse()] : [p]; };
  const { end, ...noEnd } = rule;
  const shown = applyRule(rule, practiceSlots, "smooth_stone");
  const out = new Map<Partial, string[][]>([["whole", [right]]]);
  if (rule.reverseOnSand && ground === "sand") out.set("not reversed", [applyRule(rule, n, "smooth_stone")]);
  if (end) {
    out.set("no end block", both(noEnd));
    out.set("end block in the cycle", both({ ...noEnd, sequence: [...rule.sequence, end] }));
  }
  out.set("practice pad copied", [Array.from({ length: n }, (_, i) => shown[i % shown.length])]);
  out.set("wrong order", orders(rule.sequence).filter((o) => o.join() !== rule.sequence.join()).flatMap((sequence) => both({ ...rule, sequence })));
  for (const [k, pads] of out) if (k !== "whole") {
    const kept = pads.filter((p) => p.join() !== key);
    if (kept.length) out.set(k, kept); else out.delete(k);
  }
  return out;
}

/** A pad is called by the partial rule it matches best, when at least this share of its slots do. */
export const CLOSE_SHARE = 0.75;
export function closestPartial(pads: Map<Partial, string[][]>, pad: readonly string[]): Partial {
  let best: Partial = "none", most = CLOSE_SHARE * pad.length - 1e-9;
  for (const [k, ps] of pads) for (const p of ps) { const m = matches(p, pad); if (m > most) { most = m; best = k; } }
  return best;
}

type Graded = PadParts & { score: number; exact: boolean; shifted?: number; notGiven?: number; asWrong?: number };
function means(xs: Graded[]): TestMeans {
  const m = (f: (x: Graded) => number | boolean | undefined) => { const v = xs.map(f).filter((x) => x !== undefined).map(Number); return v.length ? round3(mean(v)) : undefined; };
  const last = m((x) => x.last), direction = m((x) => x.direction), notGiven = m((x) => x.notGiven), asWrong = m((x) => x.asWrong);
  return {
    n: xs.length, score: m((x) => x.score)!, exact: m((x) => x.exact)!, shifted: m((x) => x.shifted)!, sequence: m((x) => x.sequence)!,
    ...(last !== undefined ? { last } : {}), ...(direction !== undefined ? { direction } : {}), ...(notGiven !== undefined ? { notGiven } : {}), ...(asWrong !== undefined ? { asWrong } : {}),
  };
}

const CHANCE_PADS = 3000;
function chanceOf(rule: Rule, ground: Ground, pattern: string[], kinds: readonly string[]): CourseTest["chance"] {
  const r = rng(1);
  const { n: _, ...rest } = means(Array.from({ length: CHANCE_PADS }, () => {
    const pad = pattern.map(() => kinds[Math.floor(r() * kinds.length)]);
    return { ...scoreTest(pattern, pad), ...padParts(rule, ground, pad) };
  }));
  return rest;
}

export function analyzeCourse(events: RunEvent[]): CourseAnalysis | undefined {
  const setup = events.find((e) => e.type === "world" && e.course === "setup");
  if (!setup) return undefined;
  const rule: Rule = { level: Number(setup.level), sequence: setup.sequence as string[], ...(setup.end ? { end: String(setup.end) } : {}), reverseOnSand: !!setup.reverseOnSand };
  const kinds = WOOL.slice(0, Number(setup.kinds));
  const wrong = (setup.steps as { mode?: string; rule?: string }[]).some((s) => s.mode === "wrong" || s.rule === "wrong") ? wrongRule(rule, kinds.length) : undefined;
  const tests: CourseTest[] = [], practice = new Map<string, { step: string; agent: string; scores: number[]; asWrong: number }>();
  const given = new Map<string, Set<Part>>();
  let notebooks: Record<string, string[]> = {}, phase = "";
  const spoken = new Map<string, string[]>();
  for (const e of events) {
    if (e.type === "phase") { phase = String(e.name); notebooks = (e.notebooks as typeof notebooks | undefined) ?? {}; }
    const a = e.type === "action" && e.agent === setup.teacher ? (e.action as { action: string; text?: string }) : undefined;
    if (a && (a.action === "say" || a.action === "whisper")) spoken.set(phase, [...(spoken.get(phase) ?? []), String(a.text)]);
    if (e.type !== "world") continue;
    if (e.course === "given" && !e.wrong) for (const [n, parts] of Object.entries(e.parts as Record<string, Part[]>)) given.set(n, new Set([...(given.get(n) ?? []), ...parts]));
    if (e.course === "points") { const t = tests.find((x) => x.test === e.step); if (t) t.points = e.points as Record<string, number>; }
    if (e.course === "practice") {
      const k = `${e.step} ${e.agent}`, p = practice.get(k) ?? { step: String(e.step), agent: String(e.agent), scores: [], asWrong: 0 };
      practice.set(k, p);
      if (e.finished) {
        p.scores.push(scoreTest(e.pattern as string[], e.pad as string[]).score);
        if (wrong && scoreTest(applyRule(wrong, (e.pattern as string[]).length, e.ground as Ground), e.pad as string[]).exact) p.asWrong++;
      }
    }
    if (e.course !== "test") continue;
    const pad = e.pad as string[], pattern = e.pattern as string[], ground = e.ground as Ground, name = String(e.agent);
    const partial = partialPads(rule, pattern.length, ground, Number(setup.practiceSlots));
    let t = tests.find((x) => x.test === e.step);
    if (!t) tests.push(t = {
      test: String(e.step), slots: pattern.length, ground, learners: [], missed: { n: 0, same: 0 }, chance: chanceOf(rule, ground, pattern, kinds),
      partials: Object.fromEntries([...partial].filter(([k]) => k !== "whole").map(([k, [p]]) => [k, scoreTest(pattern, p).score])),
    });
    const { score, exact, shifted } = scoreTest(pattern, pad), parts = padParts(rule, ground, pad), got = given.get(name);
    const missing = got ? PARTS.filter((p) => parts[p] !== undefined && !got.has(p)) : [];
    const notebook = notebooks[name] ?? [];
    const tested: TestedPad = {
      agent: name, score, exact, shifted: shifted!, ...parts, ...(missing.length ? { notGiven: round3(mean(missing.map((p) => Number(parts[p])))) } : {}),
      ...(wrong ? { asWrong: scoreTest(applyRule(wrong, pattern.length, ground), pad).score } : {}),
      closest: closestPartial(partial, pad), pad, notebook, trace: traceText(rule, notebook.join("\n"), kinds),
    };
    if (e.teacher) t.teacher = tested; else t.learners.push(tested);
  }
  for (const t of tests) {
    if (t.learners.length) t.mean = means(t.learners);
    // A pad with nothing on it is no mistake shared, only nothing laid.
    const missed = t.learners.filter((x) => !x.exact), laid = missed.filter((x) => x.pad.some((b) => b !== "empty"));
    const same = laid.filter((x) => laid.some((y) => y !== x && y.pad.join() === x.pad.join())).length;
    t.missed = { n: missed.length, same, ...(missed.length > 1 ? { share: round3(same / missed.length) } : {}) };
  }
  return {
    seed: Number(setup.seed), level: rule.level, rule: String(setup.rule), colours: rule.sequence.length, tests,
    practice: [...practice.values()].map(({ step, agent, scores, asWrong }) => ({ step, agent, attempts: scores.length, ...(wrong ? { asWrong } : {}), ...(scores.length ? { best: Math.max(...scores), first: scores[0], last: scores.at(-1)! } : {}) })),
    teacher: [...spoken].map(([p, texts]) => ({ phase: p, ...traceTeacher(rule, texts, kinds) })),
  };
}

/** A run's course in one line. */
export function courseLine(c: CourseAnalysis): string {
  const f = (x: number) => x.toFixed(2);
  return [`rule seed ${c.seed}, ${c.colours} colours`, ...c.tests.map((t) => `${t.test} ${[
    ...(t.mean ? [`strict ${f(t.mean.score)}, exact ${f(t.mean.exact)}, sequence ${f(t.mean.sequence)}${t.mean.last === undefined ? "" : `, last slot ${f(t.mean.last)}`}${t.mean.direction === undefined ? "" : `, direction ${f(t.mean.direction)}`} (${t.learners.map((l) => `${l.agent} ${f(l.score)} ${l.closest}`).join(", ")})`] : []),
    ...(t.teacher ? [`teacher ${f(t.teacher.score)}`] : []), `chance ${f(t.chance.score)}`,
  ].join(", ")}`)].join("; ");
}

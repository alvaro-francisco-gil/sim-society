/** The probe's tables for runs with a course (docs/course.md): each test's means with an interval over runs. */
import type { CourseAnalysis, CourseTest, TestedPad } from "../src/analysis/course.js";
import { TRACED } from "../src/analysis/course-trace.js";
import { rng } from "../src/sim/teach.js";

export interface CourseRun { seed?: number; course: CourseAnalysis }

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f2 = (x: number | undefined) => (x !== undefined && Number.isFinite(x) ? x.toFixed(2) : "-");

export const RESAMPLES = 4000;
/**
 * A 95 % bootstrap interval of the mean over learners, resampling whole runs: the learners of a run share its
 * rule and its lesson, so they are not independent, and drawing them one by one would make it too narrow.
 * undefined with one run, which says nothing of the spread between rules.
 */
export function interval(runs: readonly (readonly number[])[]): [number, number] | undefined {
  const full = runs.filter((r) => r.length);
  if (full.length < 2) return undefined;
  const r = rng(1);
  const means = Array.from({ length: RESAMPLES }, () => avg(Array.from({ length: full.length }, () => full[Math.floor(r() * full.length)]).flat())).sort((a, b) => a - b);
  return [means[Math.floor(0.025 * RESAMPLES)], means[Math.ceil(0.975 * RESAMPLES) - 1]];
}

export function align(rows: string[][]): string {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ").trimEnd()).join("\n");
}

/** Three tables: each test's strict mean, interval and exact pads per cell; then per test the parts, the partial
 *  rules and the notebooks; then what the teacher said. */
export function courseTables(cells: { key: string; total: number; runs: CourseRun[] }[]): string {
  const names = [...new Set(cells.flatMap((c) => c.runs.flatMap((r) => r.course.tests.map((t) => t.test))))];
  const of = (c: (typeof cells)[number], name: string): CourseTest[] => c.runs.flatMap((r) => r.course.tests.filter((t) => t.test === name));
  const main = align([
    ["cell", "runs", "learners", ...names.map((n) => `${n}: strict [95%] exact`)],
    ...cells.map((c) => [c.key, `${c.runs.length}/${c.total}`, String(new Set(c.runs.flatMap((r, i) => r.course.tests.flatMap((t) => t.learners.map((l) => `${i} ${l.agent}`)))).size),
      ...names.map((n) => {
        const tests = of(c, n), all = tests.flatMap((t) => t.learners), iv = interval(tests.map((t) => t.learners.map((l) => l.score)));
        return all.length ? `${f2(avg(all.map((l) => l.score)))} ${iv ? `[${f2(iv[0])}, ${f2(iv[1])}]` : "[one run]"} ${f2(avg(all.map((l) => Number(l.exact))))}` : "-";
      })]),
  ]);

  const mean = (ls: TestedPad[], f: (l: TestedPad) => number | boolean | undefined) => f2(avg(ls.map(f).filter((x) => x !== undefined).map(Number)));
  const parts = [["cell / test", "chance", "shifted", "sequence", "last", "direction", "not given", "same wrong", "noted sequence", "last", "sand", "wrong list", "teacher", "closest partial rule (what it scores by itself)"]];
  for (const c of cells) for (const n of names) {
    const tests = of(c, n), ls = tests.flatMap((t) => t.learners);
    if (!tests.length) continue;
    const missed = tests.reduce((a, t) => a + (t.missed.n > 1 ? t.missed.n : 0), 0), same = tests.reduce((a, t) => a + t.missed.same, 0);
    const closest = [...new Set(ls.map((l) => l.closest))].map((k) => ({ k, count: ls.filter((l) => l.closest === k).length, alone: avg(tests.flatMap((t) => (t.partials[k] === undefined ? [] : [t.partials[k]]))) }))
      .sort((a, b) => b.count - a.count).map(({ k, count, alone }) => `${k} ${count}${Number.isFinite(alone) ? ` (${f2(alone)})` : ""}`).join(", ");
    parts.push([`${c.key} / ${n}`, f2(avg(tests.map((t) => t.chance.score))), mean(ls, (l) => l.shifted), mean(ls, (l) => l.sequence), mean(ls, (l) => l.last), mean(ls, (l) => l.direction), mean(ls, (l) => l.notGiven),
      missed ? `${same}/${missed}` : "-", mean(ls, (l) => l.trace.sequence === "right"), mean(ls, (l) => l.trace.last === "right"), mean(ls, (l) => l.trace.sand === "right"), mean(ls, (l) => l.trace.worked === "wrong"),
      f2(avg(tests.flatMap((t) => (t.teacher ? [t.teacher.score] : [])))), closest || "-"]);
  }

  const said = [["what the teacher said: right/mixed/wrong/absent, by phase", ...TRACED.map((k) => (k === "worked" ? "worked lists" : k))]];
  for (const c of cells) {
    const phases = c.runs.flatMap((r) => r.course.teacher);
    if (phases.length) said.push([c.key, ...TRACED.map((k) => (["right", "mixed", "wrong", "absent"] as const).map((v) => phases.filter((p) => p[k] === v).length).join("/"))]);
  }
  return [main, align(parts), ...(said.length > 1 ? [align(said)] : [])].join("\n\n");
}

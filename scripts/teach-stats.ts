/**
 * The headline numbers of a teach-skill experiment, from its runs' judge.json alone:
 * pnpm research:teach <run-id>...
 * Per student pre, post and gain pooled across runs, each mean with a seeded bootstrap 95% interval
 * over students, and exact matches with a Wilson 95% interval (docs/experiments/README.md).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { simHome } from "../src/env.js";
import type { TeachingJudgement } from "../src/judge/metrics.js";

export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = k / n, d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d, h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, c - h), Math.min(1, c + h)];
}

export function bootstrapMean(xs: number[], reps = 10_000, seed = 1): [number, number] {
  if (!xs.length) return [0, 0];
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const means: number[] = [];
  for (let i = 0; i < reps; i++) { let s = 0; for (let j = 0; j < xs.length; j++) s += xs[Math.floor(r() * xs.length)]; means.push(s / xs.length); }
  means.sort((x, y) => x - y);
  return [means[Math.floor(reps * 0.025)], means[Math.floor(reps * 0.975)]];
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

export function teachStats(judgements: TeachingJudgement[]) {
  const students = judgements.flatMap((j) => Object.values(j.students)).filter((s) => s.pre && s.post);
  const pre = students.map((s) => s.pre!.score), post = students.map((s) => s.post!.score), gain = students.map((s) => s.gain!);
  const exact = students.filter((s) => s.post!.exact).length;
  const stat = (xs: number[]) => ({ mean: r3(mean(xs)), ci: bootstrapMean(xs).map(r3) });
  return {
    n: students.length, conditions: [...new Set(judgements.map((j) => j.condition))], seeds: judgements.map((j) => j.seed),
    pre: stat(pre), post: stat(post), gain: stat(gain),
    exactPost: { k: exact, n: students.length, ci: wilson(exact, students.length).map(r3) },
    perRun: judgements.map((j) => ({ seed: j.seed, ...j.mean })),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const ids = process.argv.slice(2);
  if (!ids.length) { console.log("usage: pnpm research:teach <run-id>..."); process.exit(2); }
  const dir = (id: string) => (id.includes("/") ? id : join(simHome(), "runs", id));
  const js = ids.map((id) => (JSON.parse(readFileSync(join(dir(id), "judge.json"), "utf8")) as { teaching?: TeachingJudgement }).teaching).filter((t): t is TeachingJudgement => !!t);
  console.log(JSON.stringify(teachStats(js), null, 2));
}

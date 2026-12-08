/**
 * Mood contagion (src/sim/mood.ts), read from the log: does an agent's reported mood move toward that
 * of the agents it was near? For each pair of consecutive reports by one agent (t0, v0) → (t1, v1), the
 * change v1 − v0 is set against the gap between its neighbours' mood and its own at t0 (each
 * neighbour's last report at or before t0); neighbours are the agents seen within `radius` blocks in
 * any of its observations between t0 and t1. The correlation of gap and change is the contagion signal.
 *
 * Moods drift back toward an agent's own usual level whatever its company, which alone correlates gap
 * and change, so the observed correlation is set against a baseline: the same samples with each
 * neighbour set replaced by as many agents drawn at random from all the others (shuffled pairs). Not the judge.
 */
import type { RunEvent } from "../sim/log.js";
import { MOOD_PROBE_ID } from "../sim/mood.js";
import { rng } from "../sim/teach.js";

/** Within this many blocks counts as near, as the judge's co-presence. */
export const MOOD_RADIUS = 5;
export const SHUFFLES = 500;

export interface MoodAnalysis {
  /** Per agent: its reports in time order (seconds, 1 to 5), and its mean. */
  agents: Record<string, { reports: { t: number; v: number }[]; mean?: number }>;
  /** Consecutive-report pairs that had at least one neighbour with a report. */
  samples: number;
  /** Correlation of the neighbours' gap with the change; undefined with fewer than 3 samples or no variance. */
  r?: number;
  baseline?: { mean: number; low: number; high: number; shuffles: number; share: number };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function pearson(xs: number[], ys: number[]): number | undefined {
  const n = xs.length;
  if (n < 3) return undefined;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : undefined;
}

export function analyzeMood(events: RunEvent[], radius = MOOD_RADIUS, shuffles = SHUFFLES): MoodAnalysis | undefined {
  const reports = new Map<string, { t: number; v: number }[]>();
  for (const e of events) if (e.type === "probe" && e.probe === MOOD_PROBE_ID && typeof e.answer === "number") {
    const r = reports.get(String(e.agent)) ?? [];
    r.push({ t: Number(e.t), v: e.answer });
    reports.set(String(e.agent), r);
  }
  if (!reports.size) return undefined;
  const names = [...reports.keys()].sort();
  const lastAt = (n: string, t: number) => reports.get(n)!.filter((x) => x.t <= t).at(-1)?.v;
  const obs = events.filter((e) => e.type === "observation");
  const samples: { agent: string; t0: number; v0: number; dv: number; near: string[] }[] = [];
  for (const n of names) {
    const r = reports.get(n)!;
    for (let k = 1; k < r.length; k++) {
      const { t: t0, v: v0 } = r[k - 1], { t: t1, v: v1 } = r[k];
      const near = new Set<string>();
      for (const e of obs) {
        if (e.agent !== n || Number(e.t) <= t0 || Number(e.t) > t1) continue;
        for (const p of (e.observation as { nearbyPlayers: { name: string; distance: number }[] }).nearbyPlayers)
          if (p.distance <= radius && reports.has(p.name)) near.add(p.name);
      }
      samples.push({ agent: n, t0, v0, dv: v1 - v0, near: [...near] });
    }
  }
  const gapOf = (s: (typeof samples)[number], with_: string[]) => {
    const vs = with_.map((m) => lastAt(m, s.t0)).filter((v): v is number => v !== undefined);
    return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length - s.v0 : undefined;
  };
  const used = samples.map((s) => ({ s, gap: gapOf(s, s.near) })).filter((x) => x.gap !== undefined);
  const r = pearson(used.map((x) => x.gap!), used.map((x) => x.s.dv));
  let baseline: MoodAnalysis["baseline"];
  if (r !== undefined) {
    const rand = rng(used.length * 7919 + names.length);
    const rs: number[] = [];
    for (let b = 0; b < shuffles; b++) {
      const gaps: number[] = [], dvs: number[] = [];
      for (const { s } of used) {
        const pool = names.filter((m) => m !== s.agent);
        for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
        const g = gapOf(s, pool.slice(0, s.near.length));
        if (g !== undefined) { gaps.push(g); dvs.push(s.dv); }
      }
      const x = pearson(gaps, dvs);
      if (x !== undefined) rs.push(x);
    }
    rs.sort((a, b) => a - b);
    if (rs.length) baseline = {
      mean: round3(rs.reduce((a, b) => a + b, 0) / rs.length),
      low: round3(rs[Math.floor(rs.length * 0.025)]), high: round3(rs[Math.min(rs.length - 1, Math.floor(rs.length * 0.975))]),
      shuffles: rs.length, share: round3(rs.filter((x) => x >= r).length / rs.length),
    };
  }
  const agents: MoodAnalysis["agents"] = {};
  for (const n of names) {
    const rr = reports.get(n)!;
    agents[n] = { reports: rr.map((x) => ({ t: round3(x.t / 1000), v: x.v })), mean: round3(rr.reduce((a, x) => a + x.v, 0) / rr.length) };
  }
  return { agents, samples: used.length, ...(r !== undefined ? { r: round3(r) } : {}), ...(baseline ? { baseline } : {}) };
}

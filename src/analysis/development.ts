/**
 * How a population developed: a run cut into windows (its days when it has nights, else equal spans
 * of a round length), and per window what the log holds about the population and each agent: money,
 * tests and the reach of a rule, conversation and who was near whom, mood and other probes, roles and
 * refusals, items. One pass over the events (a run of 100 agents logs ~120,000), so nothing here
 * spreads them into one call. Not the judge: the replay draws it, and `analysis.json` keeps the
 * population-level part so the runs page can set runs side by side.
 */
import { gini, scoreTest } from "../judge/metrics.js";
import type { RunEvent } from "../sim/log.js";
import { analyzeDiffusion } from "./diffusion.js";
import { messagesOf } from "./rhythm.js";

/** Near means within this many blocks, as the judge's co-presence. */
export const NEAR_BLOCKS = 5;
/** About this many windows when the run has no days. */
export const TARGET_WINDOWS = 20;
/** A window's network keeps its strongest edges up to this many. */
export const MAX_EDGES = 300;
const NICE_MS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200].map((s) => s * 1000);

export interface Window { from: number; to: number; label: string }
type Series = (number | null)[];
type Edge = [string, string, number];

/** The population-level part, small enough for analysis.json and the runs page. */
export interface DevelopmentTrend {
  windowing: "days" | "time";
  windows: Window[];
  /** Phase starts, to mark on the time axis. */
  marks: { t: number; label: string }[];
  /** Per measure, one value per window (null where the run has no data for it yet). */
  population: Record<string, Series>;
  /** The whole run in one number per population measure: counts summed over the windows, levels at
   *  the end, distinct speakers and pairs over the run, the mean score of every test. */
  run: Record<string, number>;
  /** Each agent's last value of each per-agent measure at the end of the run. */
  end: Record<string, Record<string, number>>;
}

export interface Development extends DevelopmentTrend {
  agents: string[];
  /** Per measure, per agent, one value per window. */
  agentSeries: Record<string, Record<string, Series>>;
  /** Per window, the pairs who talked and who were near, with counts, strongest first. */
  networks: { talk: Edge[][]; near: Edge[][] };
  roles?: Record<string, string>;
  currency?: string;
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function windowsOf(events: RunEvent[], endT: number): { windowing: Development["windowing"]; windows: Window[] } {
  const nights: number[] = [];
  for (const e of events) if (e.type === "phase" && e.night) nights.push(e.t);
  if (nights.length) {
    const bounds = [0, ...nights, Math.max(endT, nights.at(-1)!) + 1];
    return { windowing: "days", windows: bounds.slice(0, -1).map((from, i) => ({ from, to: bounds[i + 1], label: `day ${i + 1}` })) };
  }
  const step = NICE_MS.find((ms) => ms * TARGET_WINDOWS >= endT) ?? Math.ceil(endT / TARGET_WINDOWS / 3_600_000) * 3_600_000;
  const n = Math.max(1, Math.ceil((endT + 1) / step));
  const clock = (t: number) => { const s = Math.round(t / 1000); return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  return { windowing: "time", windows: Array.from({ length: n }, (_, i) => ({ from: i * step, to: (i + 1) * step, label: `${clock(i * step)}–${clock((i + 1) * step)}` })) };
}

/** Per agent and window, the last value set in that window; carried forward to later windows. */
class Carried {
  private m = new Map<string, Map<number, number>>();
  set(agent: string, w: number, v: number): void { (this.m.get(agent) ?? this.m.set(agent, new Map()).get(agent)!).set(w, v); }
  has(agent: string): boolean { return this.m.has(agent); }
  get size(): number { return this.m.size; }
  series(agent: string, n: number): Series {
    const at = this.m.get(agent), out: Series = [];
    let cur: number | null = null;
    for (let w = 0; w < n; w++) { if (at?.has(w)) cur = at.get(w)!; out.push(cur); }
    return out;
  }
}

/** Per agent and window, a count. */
class Counted {
  private m = new Map<string, number[]>();
  constructor(private n: number) {}
  add(agent: string, w: number, by = 1): void { (this.m.get(agent) ?? this.m.set(agent, new Array(this.n).fill(0)).get(agent)!)[w] += by; }
  series(agent: string): Series { return this.m.get(agent) ?? new Array(this.n).fill(0); }
}

export function development(events: RunEvent[]): Development {
  let endT = 0;
  for (const e of events) if (e.t > endT) endT = e.t;
  const { windowing, windows } = windowsOf(events, endT);
  const n = windows.length;
  const starts = windows.map((w) => w.from);
  const wOf = (t: number) => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= t) lo = m; else hi = m - 1; } return lo; };

  const seen = new Set<string>();
  const balance = new Carried(), items = new Carried(), score = new Carried();
  const probes = new Map<string, Carried>();
  const steps = new Counted(n), failed = new Counted(n), sent = new Counted(n), refusedBy = new Counted(n);
  const zeros = () => new Array<number>(n).fill(0);
  const earned = zeros(), paid = zeros(), bought = zeros(), tests = zeros(), testSum = zeros(), exact = zeros(), refused = zeros();
  const refusedRule = new Map<string, number[]>();
  const active = Array.from({ length: n }, () => new Set<string>());
  const near = Array.from({ length: n }, () => new Map<string, number>());
  const marks: Development["marks"] = [];
  let pattern: string[] | undefined, currency: string | undefined, roles: Record<string, string> | undefined;

  for (const e of events) {
    const w = wOf(e.t), a = e.agent;
    if (a && e.type !== "setup") seen.add(a);
    switch (e.type) {
      case "phase":
        if (!e.night) marks.push({ t: e.t, label: String(e.name) });
        break;
      case "action":
        if (!a) break;
        steps.add(a, w); active[w].add(a);
        break;
      case "result":
        if (a && e.ok === false) failed.add(a, w);
        break;
      case "observation": {
        if (!a) break;
        const o = e.observation as { inventory?: Record<string, number>; nearbyPlayers?: { name: string; distance: number }[] };
        if (o.inventory) { let s = 0; for (const v of Object.values(o.inventory)) s += v; items.set(a, w, s); }
        for (const p of o.nearbyPlayers ?? []) if (p.distance <= NEAR_BLOCKS && p.name !== a) { const k = pairKey(a, p.name); near[w].set(k, (near[w].get(k) ?? 0) + 1); }
        break;
      }
      case "probe":
        if (a && typeof e.answer === "number") { const id = String(e.probe); (probes.get(id) ?? probes.set(id, new Carried()).get(id)!).set(a, w, e.answer); }
        break;
      case "institution":
        if (e.kind === "roles") roles = e.roles as Record<string, string>;
        else if (e.kind === "refused" && a) {
          refused[w]++; refusedBy.add(a, w);
          const r = String(e.rule);
          (refusedRule.get(r) ?? refusedRule.set(r, zeros()).get(r)!)[w]++;
        }
        break;
      case "world":
        if (e.economy) {
          if (e.economy === "start") currency = String(e.currency);
          for (const [k, v] of Object.entries((e.balances as Record<string, number>) ?? {})) balance.set(k, w, v);
          if (a && typeof e.balance === "number") balance.set(a, w, e.balance);
          if (e.economy === "earn") earned[w] += Number(e.amount ?? 0);
          else if (e.economy === "pay") paid[w] += Number(e.amount ?? 0);
          else if (e.economy === "buy") bought[w]++;
        } else if ((e.teach === "setup" || e.diffusion === "setup") && Array.isArray(e.pattern)) pattern = e.pattern as string[];
        else if ((e.teach === "test" || e.diffusion === "test") && a && Array.isArray(e.pad) && pattern) {
          const s = scoreTest(pattern, e.pad as string[]);
          tests[w]++; testSum[w] += s.score; if (s.exact) exact[w]++;
          score.set(a, w, s.score);
        }
        break;
    }
  }
  const agents = [...seen];

  const talk = Array.from({ length: n }, () => new Map<string, number>());
  const messages = zeros(), whispers = zeros();
  const speakers = Array.from({ length: n }, () => new Set<string>());
  for (const m of messagesOf(events)) {
    const w = wOf(m.t);
    messages[w]++; speakers[w].add(m.agent); sent.add(m.agent, w);
    const to = m.private ? [m.to!] : (m.heard ?? agents);
    if (m.private) whispers[w]++;
    for (const b of to) if (b && b !== m.agent) { const k = pairKey(m.agent, b); talk[w].set(k, (talk[w].get(k) ?? 0) + 1); }
  }

  const diffusion = analyzeDiffusion(events);
  const reachedAt = new Map<string, number>();
  if (diffusion) for (const [name, r] of Object.entries(diffusion.agents)) if (r.reached) reachedAt.set(name, r.at ?? 0);

  const agentSeries: Development["agentSeries"] = {};
  const per = (key: string, f: (agent: string) => Series) => { agentSeries[key] = Object.fromEntries(agents.map((x) => [x, f(x)])); };
  per("steps", (x) => steps.series(x));
  per("messages sent", (x) => sent.series(x));
  per("failed actions", (x) => failed.series(x));
  if (balance.size) per(`money${currency ? ` (${currency})` : ""}`, (x) => balance.series(x, n));
  if (items.size) per("items held", (x) => items.series(x, n));
  if (score.size) per("test score", (x) => score.series(x, n));
  if (reachedAt.size) per("reached by the rule", (x) => windows.map((win) => (reachedAt.has(x) && reachedAt.get(x)! < win.to ? 1 : 0)));
  for (const [id, c] of probes) per(`probe: ${id}`, (x) => c.series(x, n));
  if (refused.some((v) => v)) per("refused", (x) => refusedBy.series(x));

  const across = (key: string, f: (vals: number[]) => number): Series => {
    const s = agentSeries[key];
    return windows.map((_, w) => { const vs = agents.map((x) => s[x][w]).filter((v): v is number => v !== null); return vs.length ? round3(f(vs)) : null; });
  };
  const sum = (vs: number[]) => vs.reduce((p, q) => p + q, 0);
  const mean = (vs: number[]) => sum(vs) / vs.length;

  const population: Development["population"] = {
    "agents acting": active.map((s) => s.size),
    steps: agents.length ? windows.map((_, w) => sum(agents.map((x) => agentSeries.steps[x][w]!))) : zeros(),
    "failed actions": windows.map((_, w) => sum(agents.map((x) => agentSeries["failed actions"][x][w]!))),
    messages, whispers,
    speakers: speakers.map((s) => s.size),
    "pairs who talked": talk.map((m) => m.size),
    "pairs who were near": near.map((m) => m.size),
  };
  const moneyKey = Object.keys(agentSeries).find((k) => k.startsWith("money"));
  if (moneyKey) {
    population[`${moneyKey}: total`] = across(moneyKey, sum);
    population[`${moneyKey}: Gini`] = across(moneyKey, gini);
    population.earned = earned; population.paid = paid; population.bought = bought;
  }
  if (items.size) { population["items: total"] = across("items held", sum); population["items: Gini"] = across("items held", gini); }
  if (score.size) {
    population["tests taken"] = tests;
    population["mean test score"] = tests.map((k, w) => (k ? round3(testSum[w] / k) : null));
    population["exact tests"] = exact;
  }
  if (reachedAt.size) population["reached by the rule"] = across("reached by the rule", sum);
  for (const id of probes.keys()) population[`probe: ${id} (mean)`] = across(`probe: ${id}`, mean);
  if (refused.some((v) => v)) { population.refused = refused; for (const [r, s] of refusedRule) population[`refused: ${r}`] = s; }

  const edges = (m: Map<string, number>): Edge[] => [...m].sort((p, q) => q[1] - p[1]).slice(0, MAX_EDGES).map(([k, c]) => { const [x, y] = k.split("|"); return [x, y, c]; });
  const FLOWS = new Set(["steps", "failed actions", "messages", "whispers", "earned", "paid", "bought", "tests taken", "exact tests", "refused"]);
  const run: Development["run"] = {};
  for (const [k, s] of Object.entries(population)) {
    if (FLOWS.has(k) || k.startsWith("refused: ")) run[k] = sum(s.map((v) => v ?? 0));
    else { const last = s.filter((v) => v !== null).at(-1); if (last !== undefined) run[k] = last as number; }
  }
  run["agents acting"] = new Set(active.flatMap((x) => [...x])).size;
  run.speakers = new Set(speakers.flatMap((x) => [...x])).size;
  run["pairs who talked"] = new Set(talk.flatMap((m) => [...m.keys()])).size;
  run["pairs who were near"] = new Set(near.flatMap((m) => [...m.keys()])).size;
  if (score.size) { const k = sum(tests); if (k) run["mean test score"] = round3(sum(testSum) / k); else delete run["mean test score"]; }
  const end: Development["end"] = {};
  for (const x of agents) {
    const row: Record<string, number> = {};
    for (const [k, s] of Object.entries(agentSeries)) {
      const counted = k === "steps" || k === "messages sent" || k === "failed actions" || k === "refused";
      const v = counted ? sum(s[x].map((y) => y ?? 0)) : s[x].at(-1);
      if (v !== null && v !== undefined) row[k] = v;
    }
    end[x] = row;
  }
  return {
    windowing, windows, marks, population, run, end, agents, agentSeries,
    networks: { talk: talk.map(edges), near: near.map(edges) },
    ...(roles ? { roles } : {}), ...(currency ? { currency } : {}),
  };
}

/** The part analysis.json keeps. */
export function trendOf(d: Development): DevelopmentTrend {
  return { windowing: d.windowing, windows: d.windows, marks: d.marks, population: d.population, run: d.run, end: d.end };
}

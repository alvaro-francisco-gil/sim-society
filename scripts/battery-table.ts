/** The probe's table for the battery (docs/battery.md): per test, the floor, the test and the ceiling side by side. */
import type { BatteryAnalysis } from "../src/analysis/battery.js";
import { ARMS, type Arm } from "../src/battery/game.js";
import { TESTS } from "../src/battery/battery.js";
import { align, interval } from "./course-table.js";

/** `beside`: the cell's settings outside the test, such as a mind's; cells that differ in them are never averaged together. */
export interface BatteryCell { key: string; model: string; total: number; beside?: readonly string[]; runs: BatteryAnalysis[] }

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : "-");

/** The least room between floor and ceiling in which a share of it means anything. */
export const ROOM = 0.1;
/** How much of the way from the floor to the ceiling the test itself got; undefined when there is no room to tell. */
export const closedShare = (main: number, floor: number, ceiling: number): number | undefined => (ceiling - floor >= ROOM ? (main - floor) / (ceiling - floor) : undefined);

/** One row per test, model and other settings; then the parts of each arm. */
export function batteryTable(cells: BatteryCell[]): string {
  const settings = (c: BatteryCell, r: BatteryAnalysis) => [JSON.stringify(r.knobs), ...(c.beside ?? [])].join(" ");
  const groups = new Map<string, { test: string; model: string; knobs: string; arms: Partial<Record<Arm, { runs: BatteryAnalysis[]; total: number }>> }>();
  for (const c of cells) for (const r of c.runs) {
    const key = [r.test, c.model, settings(c, r)].join("|");
    const g = groups.get(key) ?? { test: r.test, model: c.model, knobs: settings(c, r), arms: {} };
    groups.set(key, g);
    (g.arms[r.arm] ??= { runs: [], total: 0 }).runs.push(r);
    g.arms[r.arm]!.total = Math.max(g.arms[r.arm]!.total, c.total);
  }
  const order = (id: string) => TESTS.findIndex((t) => t.id === id);
  const all = [...groups.values()].sort((a, b) => order(a.test) - order(b.test));
  /** Said only where one test ran with more than one set of settings. */
  const label = (g: (typeof all)[number]) => (all.some((x) => x !== g && x.test === g.test && x.knobs !== g.knobs) ? `${g.test} ${g.knobs.replace(/["{}]/g, "")}` : g.test);
  const score = (g: (typeof all)[number], a: Arm) => avg((g.arms[a]?.runs ?? []).map((r) => r.score));
  const main = align([
    ["test", "step", "model", "runs", "chance", "floor", "score [95%]", "ceiling", "way made", "messages"],
    ...all.map((g) => {
      const runs = g.arms.main?.runs ?? [], iv = interval(runs.map((r) => [r.score])), any = Object.values(g.arms)[0]!.runs[0], share = closedShare(score(g, "main"), score(g, "floor"), score(g, "ceiling"));
      return [label(g), any.step, g.model, ARMS.map((a) => g.arms[a]?.runs.length ?? 0).join("/"), f2(any.chance), f2(score(g, "floor")), `${f2(score(g, "main"))}${iv ? ` [${f2(iv[0])}, ${f2(iv[1])}]` : ""}`, f2(score(g, "ceiling")), share === undefined || Number.isNaN(share) ? "-" : `${Math.round(100 * share)} %`, f2(avg(runs.map((r) => r.messages)))];
    }),
  ]);
  const parts = all.flatMap((g) => ARMS.flatMap((a) => {
    const runs = g.arms[a]?.runs ?? [];
    if (!runs.length) return [];
    const curve = runs[0].curve?.map((_, i) => f2(avg(runs.map((r) => r.curve?.[i] ?? NaN)))).join(" ");
    return [[`${label(g)} ${g.model} / ${a}`, `${Object.keys(runs[0].parts).map((k) => `${k} ${f2(avg(runs.map((r) => r.parts[k])))}`).join(", ")}${curve ? `; in order ${curve}` : ""}`]];
  }));
  return [main, parts.map(([k, v]) => `${k}: ${v}`).join("\n")].join("\n\n");
}

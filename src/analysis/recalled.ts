/** What a memory stream brought back before each decision (docs/memory.md, "What came back"), read from a run with `mind.stream.trace`. */
import type { RunEvent } from "../sim/log.js";

export interface Recalled { phase: string; agent: string; texts: string[] }

export function recalledOf(events: readonly RunEvent[]): Recalled[] {
  let phase = "";
  return events.flatMap((e) => {
    if (e.type === "phase") phase = String(e.name);
    return e.type === "memory" && e.kind === "recalled" ? [{ phase, agent: String(e.agent), texts: e.texts as string[] }] : [];
  });
}

/** The share of decisions that had a memory with these words in front of them. */
export const shareWith = (rs: readonly Recalled[], words: string): number => (rs.length ? rs.filter((r) => r.texts.some((t) => t.toLowerCase().includes(words.toLowerCase()))).length / rs.length : 0);

export function recalledLines(events: readonly RunEvent[], words: readonly string[]): string[] {
  const all = recalledOf(events);
  if (!all.length) return ["nothing of what came back is in this run's log: it needs --set mind.stream.trace=true"];
  const groups = new Map<string, Recalled[]>();
  for (const r of all) { const k = `${r.phase || "the run"}, ${r.agent}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  return [...groups].map(([name, rs]) => [`${name}: ${rs.length} decisions, ${(rs.reduce((n, r) => n + r.texts.length, 0) / rs.length).toFixed(1)} memories each`, ...words.map((w) => `"${w}" in ${Math.round(100 * shareWith(rs, w))} %`)].join("; "));
}

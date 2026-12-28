/**
 * An open-world run (docs/wild.md) in numbers, read from its log: who lived and how long, what each came to hold (the
 * distinct items, Project Sid's measure of progress), ate, killed and slept, and which actions failed and why.
 */
import type { RunEvent } from "../sim/log.js";

export interface WildLife {
  /** Minecraft days begun alive. */
  days: number;
  died?: { day: number; cause: string };
  /** Every distinct item ever held, in the order first held, with the second it was. */
  items: { item: string; second: number }[];
  ate: Record<string, number>;
  killed: Record<string, number>;
  nightsSlept: number;
  /** The lowest its food bar was seen, and its health. */
  lowest: { food: number; health: number };
  turns: Record<string, { ok: number; failed: number }>;
  /** The commonest failures, in the world's words with numbers left out. */
  failures: { why: string; times: number }[];
}
export interface WildAnalysis { days: number; people: Record<string, WildLife> }

export function analyzeWild(events: readonly RunEvent[]): WildAnalysis | undefined {
  const own = events.filter((e) => e.type === "world" && e.wild);
  if (!own.length) return undefined;
  const begun = Math.max(...own.filter((e) => e.wild === "day").map((e) => Number(e.day)));
  const people: WildAnalysis["people"] = {};
  for (const name of Object.keys(own[0].people as Record<string, unknown>)) {
    const life: WildLife = { days: begun, items: [], ate: {}, killed: {}, nightsSlept: 0, lowest: { food: 20, health: 20 }, turns: {}, failures: [] };
    const death = own.find((e) => e.wild === "death" && e.agent === name);
    if (death) { life.died = { day: Number(death.day), cause: String(death.cause) }; life.days = life.died.day; }
    const why = new Map<string, number>(), had = new Set<string>();
    let action: { action: string; item?: string; animal?: string } | undefined;
    for (const e of events) {
      if (e.agent !== name) continue;
      if (e.type === "observation") {
        const o = e.observation as { inventory: Record<string, number>; food: number; health: number };
        for (const item of Object.keys(o.inventory)) if (!had.has(item)) { had.add(item); life.items.push({ item, second: Math.round(e.t / 1000) }); }
        life.lowest = { food: Math.min(life.lowest.food, o.food), health: Math.min(life.lowest.health, Math.round(o.health)) };
      } else if (e.type === "action") action = e.action as typeof action;
      else if (e.type === "result" && action) {
        const t = (life.turns[action.action] ??= { ok: 0, failed: 0 });
        t[e.ok ? "ok" : "failed"]++;
        if (!e.ok) { const w = `${action.action}: ${String(e.message).replace(/-?\d+(\.\d+)?/g, "N")}`; why.set(w, (why.get(w) ?? 0) + 1); }
        else if (action.action === "eat") life.ate[action.item!] = (life.ate[action.item!] ?? 0) + 1;
        else if (action.action === "hunt") life.killed[action.animal!] = (life.killed[action.animal!] ?? 0) + 1;
        else if (action.action === "sleep") life.nightsSlept++;
        action = undefined;
      }
    }
    life.failures = [...why].map(([w, times]) => ({ why: w, times })).sort((a, b) => b.times - a.times).slice(0, 8);
    people[name] = life;
  }
  return { days: begun, people };
}

const list = (r: Record<string, number>) => Object.entries(r).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing";

/** A run's lives in plain words, one paragraph each (`pnpm sim run` prints it). */
export function wildLines(a: WildAnalysis): string[] {
  return Object.entries(a.people).flatMap(([n, l]) => [
    `${n} ${l.died ? `died on day ${l.died.day}: ${l.died.cause}` : `was alive on day ${l.days}, the last`}; ${l.items.length} kinds of item, ate ${list(l.ate)}, killed ${list(l.killed)}, slept ${l.nightsSlept} nights; lowest food ${l.lowest.food}, health ${l.lowest.health}`,
    ...l.failures.slice(0, 4).map((f) => `  failed ${f.times} times: ${f.why}`),
  ]);
}

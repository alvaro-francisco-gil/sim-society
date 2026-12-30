/**
 * How much each stretch of a village's life brought that it had not had before, from its runs' logs: how a number of days
 * is chosen (docs/wild.md, "How many days"). A description, not a result: the judge computes those (src/judge/).
 */
import type { RunEvent } from "./log.js";

export interface DaysLived {
  from: number; to: number;
  /** Who acted, how many turns they took, and the share of them spent on saying something to all near. */
  people: number; turns: number; said: number;
  /** Things somebody held for the first time in this village. */
  firsts: string[];
  /** Of the words said, the share never said here before. */
  newWords: number;
  /** Who was very hungry when last seen, of those who acted. */
  hungry: number;
}

/** At most this many things held for the first time, and this share of new words, is a day like the last. */
const FEW_FIRSTS = 1, FEW_WORDS = 0.05;
/** What a body calls very hungry (src/world/wild.ts), and the share of people so that means a village is not living as it did:
 *  haiku-two-b's eighth day read as one more like the last while five of eight ended it so, two of them starving (2026-12-30). */
const VERY_HUNGRY = 6, MANY = 1 / 3;
/** So many of them in a row, and the village has settled. */
const IN_A_ROW = 2;

type Entry = Partial<RunEvent> & { agent?: string; action?: { action: string; text?: string }; observation?: { inventory: Record<string, number>; food?: number } };

/** Each chapter beside all those before it. Names are no news, so the people's own are left out of the words. */
export function daysLived(chapters: readonly { from: number; to: number; events: readonly unknown[] }[], names: readonly string[]): DaysLived[] {
  const held = new Set<string>(), words = new Set<string>(), skip = new Set(names.map((n) => n.toLowerCase()));
  return chapters.map(({ from, to, events }) => {
    const firsts: string[] = [], spoken: string[] = [], who = new Set<string>(), food = new Map<string, number>();
    let turns = 0, said = 0;
    for (const e of events as Entry[]) {
      if (e.type === "observation" && e.observation!.food !== undefined) food.set(e.agent!, e.observation!.food);
      if (e.type === "observation") for (const i of Object.keys(e.observation!.inventory)) if (!held.has(i)) { held.add(i); firsts.push(i); }
      if (e.type !== "action" || !e.action) continue;
      turns++;
      who.add(e.agent!);
      if (e.action.action === "say") said++;
      if (e.action.text) spoken.push(...(e.action.text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !skip.has(w)));
    }
    const fresh = spoken.filter((w) => !words.has(w)).length;
    for (const w of spoken) words.add(w);
    return { from, to, people: who.size, turns, said: turns ? said / turns : 0, firsts, newWords: spoken.length ? fresh / spoken.length : 0, hungry: [...food.values()].filter((f) => f <= VERY_HUNGRY).length };
  });
}

/** The day from which nothing much was new, when the village's last days were all so. */
export function settledSince(days: readonly DaysLived[]): number | undefined {
  let i = days.length;
  while (i > 0 && days[i - 1].firsts.length <= FEW_FIRSTS && days[i - 1].newWords <= FEW_WORDS && days[i - 1].hungry < MANY * days[i - 1].people) i--;
  return days.length - i >= IN_A_ROW ? days[i].from : undefined;
}

export function daysLines(days: readonly DaysLived[]): string[] {
  if (!days.length) return [];
  const pct = (x: number) => `${Math.round(100 * x)}%`, since = settledSince(days);
  return [
    "  day    people  turns  said to all  new words  very hungry  held for the first time",
    ...days.map((d) => `  ${(d.from === d.to ? `${d.from}` : `${d.from}-${d.to}`).padEnd(7)}${`${d.people}`.padStart(6)}${`${d.turns}`.padStart(7)}${pct(d.said).padStart(13)}${pct(d.newWords).padStart(11)}${`${d.hungry}`.padStart(13)}  ${d.firsts.join(", ") || "-"}`),
    since === undefined ? "  still bringing something new" : `  little new since day ${since}: more days of the same are unlikely to show more, unless somebody is born, arrives or dies`,
  ];
}

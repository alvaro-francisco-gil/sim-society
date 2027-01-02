/**
 * Whose way of speaking is taken up (docs/watching.md, "Who is echoed"), after Danescu-Niculescu-Mizil and others, "Echoes of power" (2012): people
 * slip into the small words (the, but, we) of whom they answer, and more so when that person has power over them.
 *
 * Only small words are counted, as they say little of the subject. Words in a run of four taken over from the message are left out: that is quoting.
 * Each who answers is set against their own other answers, and chance pairs each of their answers that day with another message they answered.
 */
import type { Action } from "../agent/actions.js";
import type { Observation } from "../agent/observation.js";
import type { RunEvent } from "../sim/log.js";
import { rng } from "../sim/teach.js";
import { refusePeople } from "./spread.js";

const SMALL = new Set(("a an the this that these those i me my mine we us our ours you your yours he him his she her hers it its they them their theirs who which what someone anyone everyone nobody "
  + "and but or so because if when while until before after although though than as of in on at to from with without by for about into over under between through near up down out off "
  + "is are was were be been am do does did have has had will would can could should must may might not no never nothing none all any each every both some many much more most few less enough "
  + "just only still also too very really now then here there again already yet always soon perhaps maybe how why where").split(" "));
const QUOTE = 4;

const wordsOf = (text: string) => text.toLowerCase().replaceAll("’", "'").match(/[a-z]+/g) ?? [];
const runsOf = (words: readonly string[]) => words.slice(QUOTE - 1).map((_, i) => words.slice(i, i + QUOTE).join(" "));
const small = (words: readonly string[]) => new Set(words.filter((w) => SMALL.has(w)));

/** An answer: what `by` said on the turn in which they heard `to` last. */
export interface Answer { day: string; by: string; to: string; heard: string; said: string }

export function answersOf(runs: readonly { runId: string; events: readonly RunEvent[] }[]): Answer[] {
  return runs.flatMap(({ runId, events }) => {
    refusePeople(runId, events);
    const heard = new Map<string, { from: string; text: string }>(), saying = new Map<string, string>(), out: Answer[] = [];
    for (const e of events) {
      const n = e.agent as string | undefined;
      if (!n) continue;
      if (e.type === "observation") {
        const last = (e.observation as Observation).chat.filter((c) => c.from !== n && c.from !== "World").at(-1);
        if (last) heard.set(n, last); else heard.delete(n);
        saying.delete(n);
      } else if (e.type === "action") {
        const a = e.action as Action;
        if (a.action === "say" || a.action === "whisper") saying.set(n, a.text); else saying.delete(n);
      } else if (e.type === "result" && e.ok) {
        const h = heard.get(n), said = saying.get(n);
        if (h && said !== undefined) out.push({ day: runId, by: n, to: h.from, heard: h.text, said });
        heard.delete(n);
      }
    }
    return out;
  });
}

/** `echo`: of the small words heard, how many more came back than in the same person's other answers; `shuffled`: the same with another message they answered that day; `p`: how likely chance alone is to echo as much.
 *  `to`: for each who was answered, how much more those answering echoed them than they echoed others. `uneven`: how likely chance alone is to lean to some as much. */
export interface Echo { answers: number; echo: number; shuffled: number; p: number; to: { name: string; answers: number; more: number; p: number }[]; uneven: number }

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
/** Shuffles `xs` within each group of places. */
function within<T>(xs: readonly T[], groups: readonly number[][], random: () => number): T[] {
  const out = [...xs];
  for (const g of groups) for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[g[i]], out[g[j]]] = [out[g[j]], out[g[i]]]; }
  return out;
}

export function echo(all: readonly Answer[], draws = 1000, seed = 1): Echo | undefined {
  const times = (by: string) => all.filter((a) => a.by === by).length, as = all.filter((a) => times(a.by) > 1);
  if (!as.length) return undefined;
  const random = rng(seed), heard = as.map((a) => wordsOf(a.heard)), said = as.map((a) => wordsOf(a.said)), heardSmall = heard.map(small), saidSmall = said.map(small), heardRuns = heard.map((w) => new Set(runsOf(w)));
  const uses = new Map<string, { n: number; of: Map<string, number> }>();
  as.forEach((a, i) => {
    const u = uses.get(a.by) ?? { n: 0, of: new Map<string, number>() };
    u.n++;
    for (const w of saidSmall[i]) u.of.set(w, (u.of.get(w) ?? 0) + 1);
    uses.set(a.by, u);
  });
  const known = new Map<number, number>();
  /** How far answer `i` echoes what was heard in `h`. */
  const score = (i: number, h: number): number => {
    const key = i * as.length + h, was = known.get(key);
    if (was !== undefined) return was;
    const quoted = new Set(runsOf(said[i]).flatMap((r, at) => (heardRuns[h].has(r) ? Array.from({ length: QUOTE }, (_, k) => at + k) : [])));
    const own = small(said[i].filter((_, at) => !quoted.has(at))), u = uses.get(as[i].by)!;
    const x = mean([...heardSmall[h]].map((w) => Number(own.has(w)) - ((u.of.get(w) ?? 0) - Number(saidSmall[i].has(w))) / (u.n - 1)));
    known.set(key, x);
    return x;
  };
  const places = as.map((_, i) => i), byDay = new Map<string, number[]>();
  as.forEach((a, i) => { const k = `${a.day} ${a.by}`; byDay.set(k, [...(byDay.get(k) ?? []), i]); });
  const groups = [...byDay.values()];
  const scores = places.map((i) => score(i, i)), real = mean(scores);
  let chance = 0, asMuch = 1;
  for (let k = 0; k < draws; k++) {
    const other = within(places, groups, random), x = mean(places.map((i) => score(i, other[i])));
    chance += x;
    if (x >= real - 1e-12) asMuch++;
  }
  const names = [...new Set(as.map((a) => a.to))].sort(), usual = new Map(groups.flatMap((g) => { const m = mean(g.map((i) => scores[i])); return g.map((i) => [i, m] as const); }));
  const over = scores.map((s, i) => s - usual.get(i)!), index = as.map((a) => names.indexOf(a.to)), count = names.map((_, n) => index.filter((x) => x === n).length);
  const leaning = (xs: readonly number[]) => { const by = names.map(() => 0); xs.forEach((x, i) => { by[index[i]] += x; }); return by; };
  const spread = (by: readonly number[]) => by.reduce((t, x, n) => t + (x * x) / count[n], 0);
  const byReal = leaning(over), above = names.map(() => 1);
  let wider = 1;
  for (let k = 0; k < draws; k++) {
    const by = leaning(within(over, groups, random));
    by.forEach((x, n) => { if (x >= byReal[n] - 1e-12) above[n]++; });
    if (spread(by) >= spread(byReal) - 1e-12) wider++;
  }
  return {
    answers: as.length, echo: real, shuffled: chance / draws, p: asMuch / (draws + 1), uneven: wider / (draws + 1),
    to: names.map((name, n) => ({ name, answers: count[n], more: byReal[n] / count[n], p: above[n] / (draws + 1) })).sort((a, b) => b.more - a.more),
  };
}

export function echoLines(villages: readonly { id: string; answers: readonly Answer[] }[]): string[] {
  const p = (x: number) => (x < 0.001 ? "< 0.001" : x.toFixed(3)), pc = (x: number) => `${x >= 0 ? "+" : ""}${(100 * x).toFixed(1)}`;
  return villages.flatMap(({ id, answers }) => {
    const e = echo(answers);
    return e ? [
      `${id}: ${e.answers} answers; small words that came back, in points over one's usual: ${pc(e.echo)}, by chance ${pc(e.shuffled)} (p ${p(e.p)}); leaning to some people: p ${p(e.uneven)}`,
      ...e.to.map((t) => `  answering ${t.name.padEnd(10)} ${pc(t.more).padStart(5)} over how they answer others   ${String(t.answers).padStart(3)} answers   p ${p(t.p)}`),
    ] : [`${id}: nobody answered twice`];
  });
}

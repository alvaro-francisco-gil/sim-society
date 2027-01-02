/**
 * What a mind does with its day while it sleeps (docs/minds.md, "Sleep"): moments of the day come back, the
 * salient ones first; fragments of them run together into short scenes that did not happen; and in the morning a few
 * insights stay, what came back is remembered better and the rest fades. It works on the memory stream
 * (src/agent/memory-stream.ts) and asks its questions out of turn, one night at a time.
 *
 * Every part is a lever: with `scenes: 0` it is replay alone, with `insights: 0` nothing is concluded, with
 * `strengthen: 0` and `fade: 0` no memory changes weight. The questions carry no word of the theory behind them.
 */
import { z } from "zod";
import { alike, bm25, tokens } from "./bm25.js";
import { FAILED, IMPORTANCE, Memory, MemoryStream, isLived } from "./memory-stream.js";
import type { OutOfTurn } from "./mind.js";

export const SleepConfig = z.object({
  /** Which of the day's moments come back: the salient (failed, rare or weighty), the latest, or any. */
  replay: z.enum(["salient", "recent", "random"]).default("salient"),
  /** How many come back in a night. With none, and no `older`, the morning's insights are asked for all the same: the control for what replay adds to them. */
  episodes: z.number().int().min(0).max(40).default(12),
  /** How many moments of earlier days, drawn at random, come back beside them, so the new is learned among the old. */
  older: z.number().int().min(0).max(40).default(3),
  /** Scenes imagined in a night, one model call each. */
  scenes: z.number().int().min(0).max(6).default(2),
  /** From 0 to 1, how likely each further fragment of a scene is any moment ever lived rather than the one of the night most like its first. */
  strangeness: z.number().min(0).max(1).default(0.5),
  /** What is left of a scene by morning: a faint memory, marked as something that did not happen, or nothing. */
  keep: z.enum(["faint", "nothing"]).default("faint"),
  /** At most this many insights in the morning, in one model call; 0: none, and no call. */
  insights: z.number().int().min(0).max(5).default(3),
  /** Importance gained by each moment that came back (10 at most), and lost by every other moment lived (1 at least). Insights
   *  keep theirs: only what was lived fades, and an old moment that comes back is spared. */
  strengthen: z.number().min(0).max(5).default(1),
  fade: z.number().min(0).max(5).default(0.5),
  /** Which moments count in the morning as just recalled: those that came back, as many others of any day drawn at random (the control for which
   *  ones), or none. */
  freshen: z.enum(["returned", "random", "none"]).default("returned"),
}).refine((c) => !c.scenes || c.episodes > 0, { message: "scenes are made of what comes back: with episodes 0, set scenes to 0", path: ["scenes"] });
export type SleepConfig = z.infer<typeof SleepConfig>;

/** What one night did, for the log. */
export interface Night { night: number; replayed: string[]; scenes: string[]; insights: string[]; strengthened: number; faded: number }

const FRAGMENTS = 3;
/** What a failure and a moment unlike the rest of the day add to its importance, when moments are ranked by salience. */
const FAILED_BONUS = 3, RARE_BONUS = 2;
/** What one like another already back loses, at most: without it a night was twelve wordings of one note (Qwen3-8B, 2026-12-29). */
const ALIKE_LOSS = 6;
const Scene = z.object({ scene: z.string().trim().min(1).transform((t) => t.slice(0, 500)) });
const Morning = z.object({ insights: z.array(z.string().trim().min(1).max(300)) });

const list = (xs: readonly string[]) => xs.map((x) => `- ${x}`).join("\n");

/** The day's moments, one for each text: the same thing lived ten times comes back once, as its latest. */
function moments(ms: readonly Memory[]): Memory[] {
  return [...new Map(ms.map((m) => [m.text, m])).values()];
}

/** How much each moment stands out: its importance, more when it failed, more when its words are rare in the whole day, repeats included. */
export function salience(ms: readonly Memory[], day: readonly Memory[]): number[] {
  const df = new Map<string, number>();
  for (const m of day) for (const t of new Set(tokens(m.text))) df.set(t, (df.get(t) ?? 0) + 1);
  const common = ms.map((m) => { const d = new Set(tokens(m.text)); return d.size ? [...d].reduce((n, t) => n + (df.get(t) ?? 0) / day.length, 0) / d.size : 1; });
  return ms.map((m, i) => m.importance + (m.text.includes(FAILED) ? FAILED_BONUS : 0) + RARE_BONUS * (1 - common[i]));
}

function shuffled<T>(xs: readonly T[], random: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** The moments that come back in a night, in the order they do. */
export function replayed(day: readonly Memory[], c: SleepConfig, random: () => number): Memory[] {
  const ms = moments(day);
  if (c.replay === "random") return shuffled(ms, random).slice(0, c.episodes);
  if (c.replay === "recent") return ms.sort((a, b) => b.id - a.id).slice(0, c.episodes);
  const s = salience(ms, day), words = ms.map((m) => new Set(tokens(m.text))), left = new Set(ms.keys()), likest = ms.map(() => 0), out: Memory[] = [];
  while (out.length < c.episodes && left.size) {
    const next = [...left].reduce((a, b) => (s[b] - ALIKE_LOSS * likest[b] >= s[a] - ALIKE_LOSS * likest[a] ? b : a));
    left.delete(next);
    out.push(ms[next]);
    for (const i of left) likest[i] = Math.max(likest[i], alike(words[i], words[next]));
  }
  return out;
}

/** One scene's fragments: a moment that came back, then others most like it or, as strangeness has it, any ever lived. */
export function fragments(first: Memory, night: readonly Memory[], ever: readonly Memory[], strangeness: number, random: () => number): Memory[] {
  const out = [first];
  while (out.length < FRAGMENTS) {
    const free = (ms: readonly Memory[]) => ms.filter((m) => !out.some((o) => o.text === m.text));
    const near = free(night), any = free(ever);
    if (!any.length) break;
    if (random() < strangeness || !near.length) { out.push(any[Math.floor(random() * any.length)]); continue; }
    const like = bm25(tokens(first.text), near.map((m) => tokens(m.text)));
    out.push(near[like.indexOf(Math.max(...like))]);
  }
  return out;
}

/** A night, as questions one after the other; what it did when it is over, or undefined when nothing was lived since the last. */
export function* sleep(stream: MemoryStream, c: SleepConfig, random: () => number): Generator<OutOfTurn, Night | undefined> {
  const day = stream.sinceSlept().filter(isLived);
  if (!day.length) return undefined;
  const ever = moments(stream.memories.filter(isLived)), today = new Set(day.map((m) => m.text));
  const night = [...replayed(day, c, random), ...shuffled(ever.filter((m) => !today.has(m.text)), random).slice(0, c.older)];
  const scenes: string[] = [], insights: string[] = [];
  for (let i = 0; i < c.scenes; i++) {
    const parts = fragments(night[i % night.length], night, ever, c.strangeness, random);
    yield {
      kind: "scene",
      question: `You are asleep, and this takes no time. Pieces of what you lived come back, out of their order:\n${list(shuffled(parts, random).map((m) => m.text))}\nThey run together into one short scene that never happened: another place, other hands, another end. Do not go over what you did; tell the new scene as you live it, in at most three sentences.\nReply with one JSON object only: {"scene": "..."}`,
      schema: Scene,
      take: (v) => { const { scene } = v as z.infer<typeof Scene>; scenes.push(scene); return [scene]; },
    };
  }
  if (c.insights) yield {
    kind: "morning",
    question: `It is almost morning, and this takes no time. ${night.length ? `In the night these moments you lived came back to you:\n${list(night.map((m) => m.text))}\n` : ""}${scenes.length ? `You also imagined these scenes, which never happened:\n${list(scenes)}\n` : ""}What holds in all ${night.length ? "of it" : "you lived"} that will help you from tomorrow on, also where things are not the same as they were? Write at most ${c.insights} short insights, each true of what you really lived${scenes.length ? ", never of a scene alone" : ""}.\nReply with one JSON object only: {"insights": ["an insight", "another"]}`,
    schema: Morning,
    take: (v) => { insights.push(...(v as z.infer<typeof Morning>).insights.slice(0, c.insights).map((t) => `I realised: ${t}`)); return insights; },
  };
  const back = new Set(night.map((m) => m.text));
  const fresh = c.freshen === "returned" ? back : new Set(c.freshen === "none" ? [] : shuffled(ever.filter((m) => !back.has(m.text)), random).slice(0, back.size).map((m) => m.text));
  const weighed = stream.wake(back, fresh, isLived, c.strengthen, c.fade);
  if (c.keep === "faint") for (const s of scenes) stream.add("imagined", `I imagined this in my sleep, it never happened: ${s}`, IMPORTANCE.imagined);
  for (const t of insights) stream.add("insight", t, IMPORTANCE.insight);
  stream.slept();
  return { night: stream.nights, replayed: night.map((m) => m.text), scenes, insights, ...weighed };
}

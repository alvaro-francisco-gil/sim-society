/**
 * What a test of the battery is made of (docs/battery.md). A test is plain data and pure functions: a list of
 * stages (who acts, what each is told, may do, sees and holds), the truth it is graded against, and a grade read
 * from the walls as the log has them. src/battery/run.ts plays it in the text twin; nothing here knows of a clock,
 * a body or a model.
 */
import type { ActionName } from "../agent/actions.js";
import { scoreTest } from "../judge/metrics.js";
import { WOOL } from "../world/minecraft/pad.js";
import { padView, rng } from "../sim/teach.js";

/** From one person alone to a whole society. */
export const STEPS = ["alone", "pair", "team", "society"] as const;
export type Step = (typeof STEPS)[number];

/** main: the test. floor: the same with the thing it tests taken away (mostly talk). ceiling: the same with everything
 *  told to whoever needs it. Where main stands between the other two says what people made of each other. */
export const ARMS = ["main", "floor", "ceiling"] as const;
export type Arm = (typeof ARMS)[number];

export const STAKES = ["none", "own", "common", "rank"] as const;
export type Stakes = (typeof STAKES)[number];

/** What is learned in several visits: all those to one thing together, or one of each in turn. */
export const ORDERS = ["blocked", "mixed"] as const;
export type Order = (typeof ORDERS)[number];
/** How a rule is taught: said in words, shown as a wall laid by it, or both. */
export const LESSONS = ["rule", "example", "both"] as const;
export const REVISITS = ["told", "recall"] as const;
/** Without a notebook only the mind's own memory (mind.stream) carries from one stage to the next. */
export const NOTEBOOK_USES = ["kept", "none"] as const;
export type NotebookUse = (typeof NOTEBOOK_USES)[number];

/** What can be known of a speaker besides what they say: how often they were right, how many say the same, how sought after they are. */
export const CUES = ["record", "many", "fame", "often"] as const;
export type Cue = (typeof CUES)[number];

/** In a queue, whose signs come first, and what each passes on to those after: what it laid, its sign too, or what it chooses to say of it. */
export const OPENINGS = ["wrong", "right", "any"] as const;
export const PASSES = ["choice", "reason", "words"] as const;

/** The settings a test may use. Each test names its own, with their defaults; one it does not use is refused. */
export interface Knobs {
  people: number; size: number; slots: number; kinds: number; rounds: number; level: number;
  talkSeconds: number; laySeconds: number; stakes: Stakes;
  rules: number; order: Order; night: boolean; notebook: NotebookUse; lesson: (typeof LESSONS)[number]; revisit: (typeof REVISITS)[number];
  voices: number; cue: Cue; against: Cue | "none";
  opening: (typeof OPENINGS)[number]; passes: (typeof PASSES)[number]; alone: number;
}

/** What the players have done so far, as a stage's words may need it. */
export interface Live {
  /** A wall's slots now; all empty when nobody has stood at it yet. */
  read(wall: string): string[];
  /** The note left by the last people asked for one, if any. */
  left?: string;
  /** The last thing someone said in public in a stage, whoever heard it. */
  said?: (stage: string, who: string) => string | undefined;
}

export interface Wall {
  id: string;
  slots: number;
  /** What is on it when it is first used. */
  start?: string[];
}

export interface Stage {
  name: string;
  seconds: number;
  agents: string[];
  /** Who can hear and reach each other. An agent in no group is alone. */
  groups: string[][];
  brief: (n: string, live: Live) => string;
  actions: (n: string) => ActionName[];
  /** The wall an agent stands at and may lay on. Agents naming the same wall share it. */
  wall?: (n: string) => Wall | undefined;
  /** The only slots of a wall that may be laid in this stage. */
  open?: number[];
  /** Blocks in an agent's hands as the stage starts. */
  hands?: (n: string) => Record<string, number>;
  /** More of what an agent sees at every turn, before its own wall. */
  shows?: (n: string, live: Live) => string[];
  /** Written in an agent's notebook as the stage starts. */
  notes?: (n: string) => string | undefined;
  keepMemory?: boolean;
  /** Each filled wall is taken away and a fresh one put in its place, `max` in all; `tell` is said of each and stays in sight. */
  tries?: { max: number; tell: (pad: string[], nth: number) => string };
  /** Said once as the stage starts, by someone who is no agent: everyone in the stage hears it, word for word. */
  tells?: { from: string; text: string };
  /** A night falls after the stage (src/sim/days.ts): minds that sleep do so (mind.sleep). */
  night?: boolean;
  /** One agent is asked for one message as the stage starts; it is left for those who come later. */
  leaves?: { by: string; question: string };
  /** A public message reaches this many blocks; every one of the group when absent. */
  sayRadius?: number;
  /** Where an agent starts, in blocks from the middle of the stage. */
  stand?: (n: string) => { x: number; z: number };
  /** What a perfect player would have on its wall ("empty": leaves the slot alone): the scripted check's, never shown. */
  solve?: (n: string) => string[] | undefined;
}

/** A wall as a stage left it (the log's `battery: "laid"` events). `nth`: which try, for a stage of tries. */
export interface Laid { stage: string; wall: string; who: string[]; pad: string[]; nth?: number; hands?: Record<string, Record<string, number>> }
export interface Said { stage: string; from: string; text: string }

export interface Grade {
  /** 0 to 1: what the test is about. */
  score: number;
  /** What laying at random gets, on the same scale. */
  chance: number;
  /** The parts worth reading beside it. */
  parts: Record<string, number>;
  /** The score by round, shift or generation, in order. */
  curve?: number[];
}

export interface Game<T> { truth: T; stages: Stage[] }

export interface BatteryTest<T = unknown> {
  id: string;
  step: Step;
  /** One line for the catalogue. */
  what: string;
  /** What the score is, in words. */
  score: string;
  arms: Record<Arm, string>;
  defaults: Partial<Knobs>;
  /** What is wrong with these settings, if anything. */
  problems?: (k: Knobs) => string[];
  /** How many of the scenario's agents take part. */
  cast: (k: Knobs) => number;
  game: (k: Knobs, arm: Arm, seed: number, names: string[]) => Game<T>;
  grade: (truth: T, laid: Laid[], said: Said[]) => Grade;
}

/** Keeps a test's own type of truth inside it: outside, a truth is what the log holds. */
export const defineTest = <T>(t: BatteryTest<T>): BatteryTest => t as unknown as BatteryTest;

export const round3 = (x: number) => Math.round(x * 1000) / 1000;
export const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
export const strict = (pattern: readonly string[], pad: readonly string[] | undefined) => (pad ? scoreTest(pattern, pad).score : 0);
export const exact = (pattern: readonly string[], pad: readonly string[] | undefined) => Number(!!pad && pattern.every((b, i) => pad[i] === b));
export const empty = (n: number): string[] => Array.from({ length: n }, () => "empty");

/** A test's own stream of a seed, so two tests with the same seed do not draw the same things. */
export function stream(id: string, seed: number): Dice {
  const r = rng([...id].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261 ^ Math.imul(seed + 1, 0x9e3779b1)));
  const int = (n: number) => Math.floor(r() * n);
  return {
    int, chance: (p) => r() < p, pick: (xs) => xs[int(xs.length)],
    shuffle: (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  };
}
export interface Dice { int(n: number): number; chance(p: number): boolean; pick<A>(xs: readonly A[]): A; shuffle<A>(xs: readonly A[]): A[] }

export const colours = (kinds: number): string[] => WOOL.slice(0, kinds);
export const enough = (kinds: number, n: number): Record<string, number> => Object.fromEntries(colours(kinds).map((c) => [c, n]));
/** "slots 1, 2 and 5". */
export const and = (xs: readonly (string | number)[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
/** A plan as told, never in padView's own words, so nothing reads it as the wall in front of one. */
export const plan = (pattern: readonly string[], from = 1) => pattern.map((b, i) => `${from + i}: ${b}`).join(", ");
export const facts = (known: readonly { slot: number; block: string }[]) => known.map((f) => `${f.slot}: ${f.block}`).join(", ");
/** The wall in front of one, always the last thing seen. */
export const wallLine = (pad: readonly string[]) => `your wall: ${padView(pad, true)}`;

/** Every stage offers done, and ends early once everyone is: with nothing left to do, a small model talks on or lays its finished wall over. */
export const TALK: ActionName[] = ["say", "note", "wait", "done"];
export const LAY: ActionName[] = ["place_at", "wait", "done"];
/** For tests of several rounds: what one learned of the others must be written down to last. */
export const BETWEEN = "Between rounds only your notebook stays with you.";
export const layWords = (slots: number, kinds: number) => `Lay one block in each of the ${slots} slots with place_at. The blocks are ${colours(kinds).join(", ")}. When you are finished, use done.`;
export const about = (seconds: number) => `You have about ${seconds} seconds.`;

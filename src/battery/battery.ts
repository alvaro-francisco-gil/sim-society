/** The battery (docs/battery.md): every test by its id, and the scenario block that picks one and changes its settings. */
import { z } from "zod";
import { SEALED_FROM } from "../sim/teach.js";
import { WOOL } from "../world/minecraft/pad.js";
import { bet, detective, mistake, streets, voices } from "./alone.js";
import { ARMS, type BatteryTest, CUES, type Knobs, LESSONS, NOTEBOOK_USES, OPENINGS, ORDERS, PASSES, REVISITS, STAKES, STEPS, type Step } from "./game.js";
import { architect, doctor } from "./pairs.js";
import { bridge, market, turnover } from "./society.js";
import { council, liar, nightShift, queue, seams } from "./teams.js";

/** In order, from one person alone to a society. */
export const TESTS: readonly BatteryTest[] = [detective, mistake, bet, streets, voices, architect, doctor, liar, council, queue, seams, nightShift, market, turnover, bridge];
export const testOf = (id: string): BatteryTest => TESTS.find((t) => t.id === id)!;

export const Battery = z.strictObject({
  test: z.string().refine((id) => TESTS.some((t) => t.id === id), { message: `the tests are ${TESTS.map((t) => t.id).join(", ")}` }),
  arm: z.enum(ARMS).default("main"),
  /** Which instance; the run's --seed when left out. Runs of two arms with the same seed are a pair. */
  seed: z.number().int().min(0).optional(),
  // Each test uses some of these, with defaults of its own.
  people: z.number().int().min(1).max(20).optional(),
  size: z.number().int().min(1).max(10).optional(),
  slots: z.number().int().min(1).max(16).optional(),
  kinds: z.number().int().min(2).max(WOOL.length).optional(),
  rounds: z.number().int().min(1).max(20).optional(),
  level: z.number().int().min(1).max(3).optional(),
  talkSeconds: z.number().int().min(10).optional(),
  laySeconds: z.number().int().min(5).optional(),
  stakes: z.enum(STAKES).optional(),
  rules: z.number().int().min(1).max(8).optional(),
  order: z.enum(ORDERS).optional(),
  night: z.boolean().optional(),
  notebook: z.enum(NOTEBOOK_USES).optional(),
  lesson: z.enum(LESSONS).optional(),
  revisit: z.enum(REVISITS).optional(),
  voices: z.number().int().min(3).max(7).optional(),
  cue: z.enum(CUES).optional(),
  against: z.enum(["none", ...CUES]).optional(),
  opening: z.enum(OPENINGS).optional(),
  passes: z.enum(PASSES).optional(),
  alone: z.number().int().min(0).max(20).optional(),
});
export type Battery = z.infer<typeof Battery>;
export type SeededBattery = Battery & { seed: number };

export const withBatterySeed = (b: Battery, seed: number): SeededBattery => ({ ...b, seed: b.seed ?? seed });

/** A test's settings: its own defaults, changed by the scenario's. */
export function knobsOf(b: Battery): Knobs {
  const { test, arm: _arm, seed: _seed, ...set } = b;
  return { ...testOf(test).defaults, ...Object.fromEntries(Object.entries(set).filter(([, v]) => v !== undefined)) } as Knobs;
}

export function gameOf(b: SeededBattery, agents: readonly string[]) {
  const t = testOf(b.test), k = knobsOf(b);
  return { test: t, knobs: k, names: agents.slice(0, t.cast(k)), ...t.game(k, b.arm, b.seed, agents.slice(0, t.cast(k))) };
}

export function batteryProblems(b: Battery, agents: readonly string[], budgetSeconds: number): string[] {
  const t = testOf(b.test), k = knobsOf(b), out: string[] = [];
  if ((b.seed ?? 0) >= SEALED_FROM) out.push(`seed ${b.seed} is a sealed rule (${SEALED_FROM} and up): the battery uses dev seeds only`);
  for (const key of Object.keys(b)) if (!["test", "arm", "seed"].includes(key) && !(key in t.defaults)) out.push(`${t.id} does not use ${key}; it uses ${Object.keys(t.defaults).join(", ")}`);
  out.push(...(t.problems?.(k) ?? []));
  if (t.cast(k) > agents.length) out.push(`${t.id} needs ${t.cast(k)} agents here, and the scenario has ${agents.length}`);
  if (out.length) return out;
  const seconds = gameOf(withBatterySeed(b, 0), agents).stages.reduce((n, s) => n + s.seconds, 0);
  if (budgetSeconds < seconds) out.push(`the budget (${budgetSeconds} s) is shorter than the test (${seconds} s)`);
  return out;
}

/** Whether a night falls in the test, so that a mind can sleep (mind.sleep). */
export const hasNight = (b: Battery): boolean => knobsOf(b).night === true;

/** Tests by id, by step, or all. */
export function pickTests(words: readonly string[]): BatteryTest[] {
  if (!words.length || words.includes("all")) return [...TESTS];
  const unknown = words.filter((w) => !TESTS.some((t) => t.id === w) && !STEPS.includes(w as Step));
  if (unknown.length) throw new Error(`no test or step called ${unknown.join(", ")}: the steps are ${STEPS.join(", ")}; the tests ${TESTS.map((t) => t.id).join(", ")}`);
  return TESTS.filter((t) => words.includes(t.id) || words.includes(t.step));
}

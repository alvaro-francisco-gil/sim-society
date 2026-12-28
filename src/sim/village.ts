/**
 * A village that goes on (docs/wild.md, "A village"): who lives in it, how old they are, whose child each is, and the
 * chapters it has lived. Plain functions over plain data; the running is in src/sim/village-run.ts, what people may do
 * about it (raise a child, combine things) in src/sim/village-rules.ts.
 *
 * One Minecraft day is one year. A child is born at the sunrise after two adults both chose to raise one, is too small to
 * walk until WALKS_AT, and then lives as everyone does, with its parents' temperaments mixed and no memory of anything.
 */
import { NAMES } from "./population.js";
import { rng } from "./teach.js";

export interface Villager {
  name: string;
  /** The day it was born; founders were born before day 1. */
  born: number;
  description: string;
  /** How it tends to be, a few words each; a child draws each of its own from one parent or the other. */
  traits: string[];
  parents?: [string, string];
  /** What it knows as it arrives. */
  notes?: string[];
  died?: { day: number; cause: string };
  /** The day it came from elsewhere (a founder of day 1 has none): an intervention. */
  arrived?: number;
}

/** A stretch of the village's life: one run, from a sunrise to a sunrise, and the world saved at its end. */
export interface Chapter { runId: string; from: number; to: number; snapshot: string }
export interface Village {
  id: string;
  scenario: string;
  seed: number;
  people: Villager[];
  /** Pairs who both chose to raise a child, whose child comes with the next chapter. */
  chapters: Chapter[];
  /** The village and day this one was copied from. */
  copyOf?: { id: string; day: number };
  /** Everything done to it from outside, and when. */
  interventions: { day: number; what: string }[];
}

export const WALKS_AT = 5, ADULT_AT = 16, LAST_CHILD_AT = 50, OLD_AT = 55;

/** The day the village has reached: the one its next chapter begins with. */
export const today = (v: Village): number => (v.chapters.at(-1)?.to ?? 0) + 1;
export const ageOn = (p: Villager, day: number): number => day - p.born;
export const living = (v: Village): Villager[] => v.people.filter((p) => !p.died);
/** Who lives as a body from this day: alive, and old enough to walk. */
export const walking = (v: Village, day: number): Villager[] => living(v).filter((p) => ageOn(p, day) >= WALKS_AT);
/** The first day after `day` that a child born here is old enough to walk, if any will be. */
export function nextToWalk(v: Village, day: number): number | undefined {
  const days = living(v).map((p) => p.born + WALKS_AT).filter((d) => d > day);
  return days.length ? Math.min(...days) : undefined;
}

/** The chance of dying of old age on a day: none before OLD_AT, 3 % more each year after it. */
export const dyingChance = (age: number): number => Math.min(1, Math.max(0, (age - OLD_AT) * 0.03));

/** A number between 0 and 1 for one thing about one person on one day: the same whenever the day is run again. */
export function lot(seed: number, ...of: (string | number)[]): number {
  let h = seed | 0;
  for (const c of of.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return rng(h >>> 0)();
}

/** Who dies of old age as this day begins. */
export const dyingToday = (v: Village, day: number): Villager[] => walking(v, day).filter((p) => lot(v.seed, "age", p.name, day) < dyingChance(ageOn(p, day)));

/** Parent and child, brothers and sisters, grandparent and grandchild, aunts and uncles. */
export function kin(v: Village, a: string, b: string): boolean {
  const parents = (n: string) => v.people.find((p) => p.name === n)?.parents ?? [];
  const up = (n: string) => [n, ...parents(n), ...parents(n).flatMap(parents)];
  const theirs = new Set(up(b));
  return up(a).some((n) => theirs.has(n));
}

/** Why these two cannot raise a child on this day, or undefined. */
export function cannotRaise(v: Village, a: string, b: string, day: number): string | undefined {
  const [p, q] = [a, b].map((n) => living(v).find((x) => x.name === n));
  if (!p || !q || a === b) return `${b} does not live here`;
  for (const [x, who] of [[p, "you are"], [q, `${b} is`]] as const) {
    if (ageOn(x, day) < ADULT_AT) return `${who} too young`;
    if (ageOn(x, day) > LAST_CHILD_AT) return `${who} too old`;
  }
  if (kin(v, a, b)) return `${b} is your family`;
  const small = living(v).find((c) => c.parents && (c.parents.includes(a) || c.parents.includes(b)) && ageOn(c, day) < WALKS_AT);
  if (small) return `${small.name} is still too small`;
  return undefined;
}

/** A name nobody here has or had: the one the parents want when it can be one, else the next free. */
export function childName(v: Village, wanted: string | undefined): string {
  const taken = new Set(v.people.map((p) => p.name.toLowerCase()));
  if (wanted && /^[A-Za-z]{3,16}$/.test(wanted) && !taken.has(wanted.toLowerCase())) return wanted[0].toUpperCase() + wanted.slice(1).toLowerCase();
  const free = NAMES.find((n) => !taken.has(n.toLowerCase()));
  if (free) return free;
  for (let i = 2; ; i++) { const n = `${NAMES[taken.size % NAMES.length]}${i}`; if (!taken.has(n.toLowerCase())) return n; }
}

/** The child two people raise, born this day. It knows who its parents are, and nothing else. */
export function child(v: Village, parents: [string, string], wanted: string | undefined, day: number): Villager {
  const [a, b] = parents.map((n) => v.people.find((p) => p.name === n)!), name = childName(v, wanted);
  const traits = Array.from({ length: Math.max(a.traits.length, b.traits.length) }, (_, i) => {
    const [x, y] = [a.traits[i], b.traits[i]];
    return x && y ? (lot(v.seed, "trait", name, i) < 0.5 ? x : y) : x ?? y;
  });
  return { name, born: day, parents, traits: [...new Set(traits)], description: `You were born here. Your parents are ${a.name} and ${b.name}.` };
}

/** A copy of a village as it stood at a sunrise, to change one thing in: the chapters up to that day, and nobody born or dead after it. */
export function copyVillage(v: Village, id: string, day: number): Village {
  const chapters = v.chapters.filter((c) => c.to < day);
  if ((chapters.at(-1)?.to ?? 0) + 1 !== day || !chapters.length) throw new Error(`${v.id} has no saved sunrise of day ${day}: ${v.chapters.map((c) => c.to + 1).join(", ") || "none yet"}`);
  const people = v.people.filter((p) => (p.arrived ?? p.born) <= day).map((p) => { const { died, ...rest } = p; return structuredClone(died && died.day < day ? p : rest); });
  return { ...structuredClone(v), id, chapters: structuredClone(chapters), people, copyOf: { id: v.id, day }, interventions: v.interventions.filter((i) => i.day < day) };
}

/** What is wrong with a village's data, so a chapter never starts from a broken one. */
export function villageProblems(v: Village): string[] {
  const out: string[] = [], names = v.people.map((p) => p.name);
  if (new Set(names).size !== names.length) out.push("two people share a name");
  for (const [i, c] of v.chapters.entries()) if (c.from !== (v.chapters[i - 1]?.to ?? 0) + 1) out.push(`chapter ${i + 1} begins on day ${c.from}, not after the one before it`);
  for (const p of v.people) for (const q of p.parents ?? []) if (!names.includes(q)) out.push(`${p.name}'s parent ${q} never lived here`);
  return out;
}

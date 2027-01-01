/**
 * A village that goes on (docs/wild.md, "A village"): who lives in it, how old they are, whose child each is, and the
 * chapters it has lived. Plain functions over plain data; the running is in src/sim/village-run.ts, what people may do
 * about it (raise a child, combine things) in src/sim/village-rules.ts.
 *
 * One Minecraft day is one year. A child is born at the sunrise after two adults both chose to raise one, is too small to
 * walk until WALKS_AT, and then lives as everyone does, with its parents' temperaments mixed and no memory of anything.
 */
import type { Rest } from "../world/minecraft/wild.js";
import { drawSecrets, secretWords } from "../world/secrets.js";
import { NAMES } from "./population.js";
import { rng } from "./teach.js";
import type { WantName } from "./wants.js";

export interface Villager {
  name: string;
  /** The day it was born; founders were born before day 1. */
  born: number;
  description: string;
  /** How it tends to be, a few words each; a child draws each of its own from one parent or the other. */
  traits: string[];
  parents?: [string, string];
  /** What it wants besides staying alive (src/sim/wants.ts), and the world's tick when each was last met. */
  wants?: WantName[];
  met?: Partial<Record<WantName, number>>;
  /** It has told somebody that it would like a child, or spoken of one. */
  confided?: boolean;
  /** The world's tick when it last saw each of the others. */
  seen?: Record<string, number>;
  /** The deaths it knows of: it was there, came upon the body, or was told by one who knew. */
  saw?: { day: number; cause: string; found?: boolean; from?: string; laid?: string }[];
  /** The last it said of having a child to somebody, and the last somebody said of it to them. */
  ofChild?: Partial<Record<"said" | "heard", { day: number; who: string; text: string }>>;
  /** Where it last slept, and when it woke and was last spoken to. */
  rest?: Rest;
  /** What it did with its hands, today and the day before, as it remembers it. */
  deeds?: { day: number; what: string }[];
  /** What it knows for good: as it arrived, and what it has found out by putting things together. */
  notes?: string[];
  /** And where, for whoever comes by. */
  /** `taken`: what remains of it has been taken up; `laid`: and laid down, where. */
  died?: { day: number; cause: string; at?: { x: number; y: number; z: number }; taken?: true; laid?: string };
  /** It died on this day, where people play too, and is back at the next sunrise. */
  fell?: { day: number; cause: string };
  /** The day it came from elsewhere (a founder of day 1 has none): an intervention. */
  arrived?: number;
}

/** A stretch of the village's life: one run, from a sunrise to a sunrise, and the world and the people as they were at its
 *  end (chapters lived before 2026-12-30 have no people). */
export interface Chapter { runId: string; from: number; to: number; snapshot: string; expecting: Expected[]; people?: Villager[] }
export interface Expected { parents: [string, string]; name?: string }
export interface Village {
  id: string;
  scenario: string;
  seed: number;
  people: Villager[];
  chapters: Chapter[];
  /** Children two people have chosen to raise, born at the next sunrise. */
  expecting: Expected[];
  /** Before the first shelter's door, where whoever comes for the first time or comes back stands. */
  door?: { x: number; y: number; z: number };
  /** The village and day this one was copied from. */
  copyOf?: { id: string; day: number };
  /** Everything done to it from outside, and when. */
  interventions: { day: number; what: string }[];
}

export const WALKS_AT = 5, ADULT_AT = 16, LAST_CHILD_AT = 50, OLD_AT = 55;

/** A village as its founders arrive: the scenario's people, with their ages, and nobody's child yet. */
export function foundVillage(s: { id: string; wild?: { secrets?: { count: number; seed: number; known: Record<string, number> } }; agents: readonly { name: string; description: string; temperament?: string; age?: number; wants?: WantName[]; notes?: string[] }[] }, seed: number, id = s.id): Village {
  const w = s.wild?.secrets, secrets = w ? drawSecrets(w.seed, w.count) : [];
  const notes = (a: { name: string; notes?: string[] }) => [...(a.notes ?? []), ...(w?.known[a.name] ? [secretWords(secrets[w.known[a.name] - 1])] : [])];
  return {
    id, scenario: s.id, seed, chapters: [], expecting: [], interventions: [],
    people: s.agents.map((a) => ({ name: a.name, born: 1 - (a.age ?? 30), description: a.description, traits: a.temperament?.split("; ") ?? [], ...(a.wants ? { wants: a.wants } : {}), ...(notes(a).length ? { notes: notes(a) } : {}) })),
  };
}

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
  // Of what its parents want, it wants some; a child of its own is for later, as it is for everyone.
  const wants = [...new Set([...(a.wants ?? []), ...(b.wants ?? [])])].filter((w) => w === "child" || lot(v.seed, "want", name, w) < 0.5);
  return { name, born: day, parents, ...(a.wants || b.wants ? { wants } : {}), traits: [...new Set(traits)], description: `You were born here, and speak the language everyone here speaks. Your parents are ${a.name} and ${b.name}.` };
}

/**
 * A copy of a village as it stood at a sunrise, to change one thing in: the chapters up to that day, and its people as they
 * were, with nothing they did, saw or heard later. Marc of haiku-4b was told for five days, Vera beside him, that he had seen
 * her starve: it had happened in the village copied, on the day after (2026-12-29).
 */
export function copyVillage(v: Village, id: string, day: number): Village {
  const chapters = v.chapters.filter((c) => c.to < day);
  if ((chapters.at(-1)?.to ?? 0) + 1 !== day || !chapters.length) throw new Error(`${v.id} has no saved sunrise of day ${day}: ${v.chapters.map((c) => c.to + 1).join(", ") || "none yet"}`);
  const people = chapters.at(-1)!.people ?? (day === today(v) ? v.people : undefined);
  if (!people) throw new Error(`${v.id} did not keep what its people knew on day ${day}: it can be copied from ${today(v)}`);
  return { ...structuredClone(v), id, chapters: structuredClone(chapters), people: structuredClone(people), expecting: structuredClone(chapters.at(-1)!.expecting), copyOf: { id: v.id, day }, interventions: v.interventions.filter((i) => i.day < day) };
}

/** What is wrong with a village's data, so a chapter never starts from a broken one. */
export function villageProblems(v: Village): string[] {
  const out: string[] = [], names = v.people.map((p) => p.name);
  if (new Set(names).size !== names.length) out.push("two people share a name");
  for (const [i, c] of v.chapters.entries()) if (c.from !== (v.chapters[i - 1]?.to ?? 0) + 1) out.push(`chapter ${i + 1} begins on day ${c.from}, not after the one before it`);
  for (const p of v.people) for (const q of p.parents ?? []) if (!names.includes(q)) out.push(`${p.name}'s parent ${q} never lived here`);
  return out;
}

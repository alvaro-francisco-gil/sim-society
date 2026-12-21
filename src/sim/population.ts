/**
 * Populations: agents that differ, drawn from a distribution with a seed, so a run varies who is in
 * the group without hand-writing every agent (docs/plans/ongoing/engine.md, Done).
 *
 * A scenario's `population` names traits, each with weighted values. Every agent (the listed ones,
 * then generated ones up to `count`) draws one value per trait. A value adds a sentence to the
 * agent's description and may preload lines in its notebook: prior knowledge that is real, not
 * claimed. The draw is a pure function of the seed and the agent's place in the list, and the drawn
 * profile is written on the agent itself, so the manifest's scenario holds it.
 *
 * Profiles are written in plain words by default: a description that names the theory under test
 * ("intrinsic motivation", "self-efficacy") invites the model to perform it (A-no-theory-performance).
 * Such words are refused unless the population sets theoryWords: true.
 */
import { z } from "zod";
import { rng } from "./teach.js";

const TraitValue = z.object({
  value: z.string(),
  weight: z.number().positive().default(1),
  /** Added to the agent's description, in second person: "You have laid patterns before." */
  text: z.string().default(""),
  /** Preloaded in the agent's notebook. */
  notes: z.array(z.string()).default([]),
});

export const Population = z.object({
  seed: z.number().int().min(0),
  /** Agents in all: the listed ones first, then generated ones named from NAMES. Absent: only the listed. */
  count: z.number().int().min(1).max(200).optional(),
  /** The description of a generated agent, before its trait sentences. */
  description: z.string().default(""),
  traits: z.array(z.object({ name: z.string().regex(/^[a-z0-9_-]+$/), values: z.array(TraitValue).min(1) })).min(1),
  /** Leave the agents' listed descriptions alone and only draw for generated ones. */
  generatedOnly: z.boolean().default(false),
  /** Allow theory vocabulary in trait texts (refused by default). */
  theoryWords: z.boolean().default(false),
});
export type Population = z.infer<typeof Population>;

/** Words that name a learning theory rather than describe a person. */
export const THEORY_WORDS = [
  "motivation", "motivated", "intrinsic", "extrinsic", "self-efficacy", "efficacy", "growth mindset", "fixed mindset",
  "mindset", "zone of proximal development", "metacogniti", "social energy", "self-determination",
];

/** Names for generated agents, all valid Minecraft usernames; past the list, a number is added. */
export const NAMES = [
  "Ana", "Bruno", "Carla", "Dario", "Elena", "Fede", "Gala", "Hugo", "Irene", "Jaime", "Kira", "Luis", "Marta", "Nico",
  "Olga", "Pablo", "Quima", "Rosa", "Sergio", "Tania", "Ulises", "Vera", "Wilma", "Xavi", "Yara", "Zoe", "Adela",
  "Basilio", "Celia", "Diego", "Eva", "Felix", "Gloria", "Hector", "Ines", "Jorge", "Laia", "Mario", "Nuria", "Oscar",
  "Paula", "Raul", "Sara", "Tomas", "Ursula", "Victor", "Ximena", "Yago", "Zaida", "Alba", "Bea", "Cesar", "Dora",
  "Emilio", "Fina", "Gil", "Hada", "Ivan", "Julia", "Leo",
];

export interface Agent { name: string; description: string; temperament?: string; notes?: string[]; profile?: Record<string, string> }

export function populationProblems(p: Population, listed: number): string[] {
  const out: string[] = [];
  if (p.count !== undefined && p.count < listed) out.push(`count ${p.count} is fewer than the ${listed} agents listed`);
  if (!p.theoryWords)
    for (const t of p.traits) for (const v of t.values)
      for (const w of THEORY_WORDS)
        if (`${v.text} ${v.notes.join(" ")}`.toLowerCase().includes(w))
          out.push(`trait ${t.name}=${v.value} uses "${w}", a theory's word; describe the person plainly, or set theoryWords`);
  if (new Set(p.traits.map((t) => t.name)).size !== p.traits.length) out.push("two traits share a name");
  return out;
}

function pick<T extends { weight: number }>(values: readonly T[], r: number): T {
  const total = values.reduce((s, v) => s + v.weight, 0);
  let x = r * total;
  for (const v of values) if ((x -= v.weight) < 0) return v;
  return values.at(-1)!;
}

/** The scenario's agents with the population drawn: names, descriptions, preloaded notes, profiles.
 *  reserved: names taken elsewhere (the people who join), never given to a generated agent. */
export function drawPopulation(p: Population, listed: readonly Agent[], reserved: readonly string[] = []): Agent[] {
  const taken = new Set([...listed.map((a) => a.name), ...reserved]);
  const fresh = (i: number): string => {
    for (let k = i; ; k++) {
      const name = k < NAMES.length ? NAMES[k] : `${NAMES[k % NAMES.length]}${Math.floor(k / NAMES.length) + 1}`;
      if (!taken.has(name)) { taken.add(name); return name; }
    }
  };
  const all: Agent[] = [...listed.map((a) => ({ ...a }))];
  for (let i = 0; all.length < (p.count ?? listed.length); i++) all.push({ name: fresh(i), description: p.description });
  return all.map((a, idx) => {
    // Already drawn (a manifest's scenario read again): drawing twice would add every sentence twice.
    if (a.profile || (p.generatedOnly && idx < listed.length)) return a;
    const draw = rng(p.seed * 7919 + idx);
    const profile: Record<string, string> = {};
    const texts: string[] = [], notes: string[] = [...(a.notes ?? [])];
    for (const t of p.traits) {
      const v = pick(t.values, draw());
      profile[t.name] = v.value;
      if (v.text) texts.push(v.text);
      notes.push(...v.notes);
    }
    return {
      ...a,
      description: [a.description, ...texts].filter(Boolean).join(" "),
      ...(notes.length ? { notes } : {}),
      profile,
    };
  });
}

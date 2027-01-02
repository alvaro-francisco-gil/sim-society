import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ACTION_NAMES, ActionName } from "../agent/actions.js";
import { Days, daysProblems } from "./days.js";
import { Economy, economyProblems } from "./economy.js";
import { Probe } from "./probes.js";
import { Teach, teachProblems } from "./teach.js";
import { Diffusion, diffusionProblems } from "./diffusion.js";
import { Chain, chainProblems } from "./chain.js";
import { Course, courseProblems } from "./course.js";
import { Battery, batteryProblems, hasNight } from "../battery/battery.js";
import { Mood, moodProblems } from "./mood.js";
import { drawPopulation, Population, populationProblems } from "./population.js";
import { Institution, institutionProblems } from "./institution.js";
import { tourStops } from "./presentation.js";
import { Project, projectProblems } from "./project.js";
import { Exam, examProblems } from "./exam.js";
import { Hunger, hungerProblems } from "./hunger.js";
import { Lives, livesProblems } from "./lives.js";
import { WANT_NAMES } from "./wants.js";
import { Wild, wildProblems } from "./wild.js";
import { BRIEFS } from "../agent/mind.js";
import { StreamConfig } from "../agent/memory-stream.js";
import { SleepConfig } from "../agent/sleep.js";
import { PeopleConfig } from "../agent/people-memory.js";
import { SkillsConfig } from "../agent/skills.js";
import { Grounds, groundsProblems } from "../world/grounds.js";
import { Buildings, ZoneSpec, buildingsProblems, scenarioRoomNames, zoneProblems } from "../world/buildings.js";

/**
 * What one observation shows of what was heard, in characters (src/agent/observation.ts). Unbounded,
 * a waiting agent's prompt outgrew the 6,144 tokens vLLM serves (infra/models/serve-vllm.sh) and every
 * later call was refused (place-hall, 2026-12-09). 1,500 characters are about 400 tokens: with the
 * default 8 remembered steps the heard lines of one prompt stay under about 3,600 tokens, beside a
 * system prompt of about 300 and the rest of nine observations, about 1,000.
 */
export const HEARD_CHARS = 1500;

/**
 * What one observation shows of what others were seen doing, in characters: the same rule as heard
 * lines. A sighting is about 25 characters ("Bruno picked up 3 oak_log"), so 300 are about the 12 shown
 * before the cap, about 100 Qwen3 tokens (3.0 characters a token on Seen lines).
 */
export const SEEN_CHARS = 300;

/** The fewest characters one prompt token stands for, rounded down: Qwen3's tokenizer measured 3.2 on the
 *  worst-case prompt below, 4.4 on English talk, 3.4 on Spanish talk, 3.0 on Seen lines (2026-12-10). */
export const CHARS_PER_TOKEN = 3;

/**
 * The whole prompt, system and every message, in characters (fitPrompt, src/agent/mind.ts): past it the
 * oldest remembered steps are left out and counted, never the current observation or the system prompt.
 * Heard and Seen bound each observation, not the nine a prompt holds: one whose eight remembered steps
 * were each full of talk, sightings and named players measured 25,400 characters, 7,920 tokens, past the
 * context vLLM serves (tests/prompt-bound.test.ts); under this budget it is 4,650 tokens. 15,000
 * characters are at most 5,000 tokens at CHARS_PER_TOKEN; with about 200 tokens of chat template and the
 * 400-token reply (REPLY_TOKENS) that stays under the 6,144 served (VLLM_MAX_LEN, infra/models/serve-vllm.sh),
 * which `pnpm sim run` reads from the server and checks against this (src/sim/cli.ts).
 */
export const PROMPT_CHARS = 15_000;

/** Before SEEN_CHARS (2026-12-10) each body kept the first 12 sightings between two steps and dropped
 *  the rest unsaid; a run recorded then replays that way (src/sim/run.ts). */
export const SEEN_BEFORE_CAP = 12;

/**
 * Speaking takes time: a say or whisper holds its speaker for its length over this many characters a
 * second, at least SPEECH_MIN_MS, in both settings (src/sim/run.ts). About 150 words a minute, a
 * conversational pace. Without it a say cost only the model call, and four Qwen3-4B agents in a text-twin
 * place test said about 1,325 things each in 600 s (2026-12-10); the place runs' messages average 68
 * characters, about 4.5 s at this rate.
 */
export const SPEECH_CHARS_PER_SECOND = 15;
/** The shortest speech: a "yes" still takes a moment to say. */
export const SPEECH_MIN_MS = 1000;
/** How long a message takes to say at charsPerSecond. */
export const speakingMs = (text: string, charsPerSecond: number): number => Math.max(SPEECH_MIN_MS, Math.round((text.length / charsPerSecond) * 1000));

/** A scenario: who lives in the world, what they are told, how the world is set up, the budget. */
export const Scenario = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  description: z.string(),
  /** The situation every agent is told, in second person or neutral prose. */
  world: z.string(),
  agents: z.array(z.object({
    name: z.string().regex(/^[A-Za-z0-9_]{3,16}$/, "a Minecraft username: 3-16 letters, digits or _"),
    description: z.string(),
    /** One line of how the agent tends to meet others and what happens to it (confronts, lets it go, tells the
     *  teacher…): shown in its system prompt as its temperament (src/agent/mind.ts). */
    temperament: z.string().optional(),
    /** Its age in years, in the open world, where a day is a year (src/sim/village.ts). */
    age: z.number().int().min(5).max(90).optional(),
    /** What it wants besides staying alive, in the open world (src/sim/wants.ts). */
    wants: z.array(z.enum(WANT_NAMES)).optional(),
    /** Lines in the agent's notebook when the run starts: prior knowledge it really has. */
    notes: z.array(z.string()).optional(),
    /** The traits drawn for it by the population; written by the engine, read by analyses. */
    profile: z.record(z.string(), z.string()).optional(),
  })).min(1),
  /** People who join with a real Minecraft client (Minecraft only): the run waits for them, places
   *  them with the agents, and logs them like agents, marked human (src/sim/humans.ts). */
  humans: z.array(z.string().regex(/^([A-Za-z0-9_]{3,16}|\.[A-Za-z0-9_]{1,15})$/, "a Minecraft username (3-16 letters, digits or _), or a Switch player's: . and their gamertag, spaces as _, 16 in all")).default([]),
  /** How long the run waits for every person to join before it gives up. */
  humanJoinSeconds: z.number().int().min(1).default(300),
  /** Agents that differ, drawn with a seed (src/sim/population.ts): traits added to every agent,
   *  and more agents generated up to count. Drawn when the scenario is read, so the manifest has them. */
  population: Population.optional(),
  /** Server commands run once before the agents are placed (no leading slash). */
  setup: z.array(z.string()).default([]),
  /** Server commands run once after the agents are placed: build or give things around them,
   *  e.g. "execute at Ana run setblock ~2 ~ ~ chest", "give @a bread 2". */
  afterPlacement: z.array(z.string()).default([]),
  /** Place the agents on the surface within radius blocks of (x, z), or of the nearest biome
   *  of a kind (e.g. "minecraft:forest") from the world spawn. */
  spread: z.union([
    z.object({ x: z.number(), z: z.number(), radius: z.number().min(1) }),
    z.object({ biome: z.string().regex(/^[a-z_]+:[a-z_]+$/), radius: z.number().min(1) }),
  ]).optional(),
  /** A commons the engine keeps: a grove that regrows between seasons (GovSim's structure).
   *  It is built at the centre of the placement. The run lasts seasons × seasonSeconds. */
  commons: z.object({
    kind: z.literal("grove"),
    side: z.number().int().min(2).max(8),
    spacing: z.number().int().min(4).default(5),
    initial: z.number().int().min(1),
    growth: z.number().min(1).default(2),
    seasons: z.number().int().min(1),
    seasonSeconds: z.number().int().min(10),
  }).optional(),
  /** Tape the run in Minecraft, to film it afterwards (src/filming/tape.ts, docs/videos.md "Footage"). Off unless a run is
   *  meant to be seen: it costs a connection and about 10 MB, and nothing is drawn while the run goes on. */
  record: z.boolean().default(false),
  budget: z.object({
    /** Counted from run_start, after setup (joining, building, staging, placing). */
    seconds: z.number().int().min(10),
    stepsPerAgent: z.number().int().min(1),
  }),
  mind: z.object({
    memorySteps: z.number().int().min(0).default(8),
    /** How remembered steps are shown: "whole", or "changes", only what changed since the step before
     *  (src/agent/mind.ts fitPrompt, docs/memory.md). The current observation is always whole. */
    history: z.enum(["whole", "changes"]).default("whole"),
    /** Where a note is written: "action", the note action, a turn of its own; or "beside", an optional "note" on any
     *  action, written under the same checks while the turn goes to the action (docs/memory.md). */
    notes: z.enum(["action", "beside"]).default("action"),
    /** Whether the actions' examples carry values ("given") or name what goes there ("blank"; docs/memory.md). */
    examples: z.enum(["given", "blank"]).default("given"),
    /** Where a phase's instructions stand in the prompt: "before" the notebook and what is remembered, "after" them,
     *  the last thing read before the actions, or "both" (docs/minds.md). */
    briefs: z.enum(BRIEFS).default("before"),
    /** A turn that changed nothing (ActionResult.wasted): its result alone, "plain"; or "told", with how many such turns
     *  in a row that makes and to do something else (docs/memory.md). */
    wastedTurns: z.enum(["plain", "told"]).default("plain"),
    temperature: z.number().min(0).max(2).default(0.7),
    /** Let agents think before each reply, in at most `tokens` tokens: all of them, or those named (a teacher).
     *  For models that can (Qwen3). The text twin charges a thought no world time (docs/memory.md). */
    think: z.object({ tokens: z.number().int().min(1), agents: z.array(z.string()).optional() }).optional(),
    /** How many characters of what was heard one observation shows, the most recent first; null: all. */
    heardChars: z.number().int().min(1).nullable().default(HEARD_CHARS),
    /** How many characters of what others were seen doing one observation shows, the most recent first;
     *  null: the first SEEN_BEFORE_CAP sightings, the rule before it. */
    seenChars: z.number().int().min(1).nullable().default(SEEN_CHARS),
    /** How many characters the whole prompt holds; the oldest remembered steps are left out past it. null: no budget. */
    promptChars: z.number().int().min(1).nullable().default(PROMPT_CHARS),
    /** A memory stream with retrieval and reflection (src/agent/memory-stream.ts, docs/memory.md). */
    stream: StreamConfig.optional(),
    /** What a mind does with its day while it sleeps, on its memory stream (src/agent/sleep.ts, docs/minds.md). */
    sleep: SleepConfig.optional(),
    /** A skill library: procedures that worked, saved and reused (src/agent/skills.ts, docs/memory.md). */
    skills: SkillsConfig.optional(),
    /** What each agent keeps of each other person: hits felt and seen (src/agent/people-memory.ts, docs/memory.md). */
    people: PeopleConfig.optional(),
  }).default({ memorySteps: 8, history: "whole", notes: "action", examples: "given", briefs: "before", wastedTurns: "plain", temperature: 0.7, heardChars: HEARD_CHARS, seenChars: SEEN_CHARS, promptChars: PROMPT_CHARS }),
  actionTimeoutSeconds: z.number().min(5).default(60),
  /** How fast agents speak: a say or whisper holds its speaker its length over this many characters a
   *  second (at least SPEECH_MIN_MS); talk is never refused, only paced. null: speech takes no time. */
  speechCharsPerSecond: z.number().positive().nullable().default(SPEECH_CHARS_PER_SECOND),
  /** How bodies get into a named room (go_to_room) and how people's "Where is…" works: a walk, or moved there at
   *  once. For everyone in a run alike, never for people alone (docs/playing-the-features.md). */
  travel: z.enum(["walk", "teleport"]).default("walk"),
  /** The actions agents are offered; all when absent. A scenario with no chest leaves out the
   *  chest actions, or agents spend their turns looking for one. */
  actions: z.array(z.enum(ACTION_NAMES as [ActionName, ...ActionName[]])).min(1).optional(),
  /** The teach-skill task: a pattern taught and tested on pads, in phases (src/sim/teach.ts).
   *  Each phase sets its own actions; the scenario's actions are not used. */
  teach: Teach.optional(),
  /** Hearing by distance: a public message reaches only agents within sayRadius blocks (and, with
   *  wallsBlock, with no solid block on the line between their eyes). Whispers reach any distance
   *  unless whisperRadius is set. Absent: chat is server-wide, as in Minecraft. */
  hearing: z.object({
    sayRadius: z.number().positive(),
    wallsBlock: z.boolean().default(false),
    whisperRadius: z.number().positive().optional(),
  }).optional(),
  /** The text twin's own settings; Minecraft ignores them. windowMs > 0 wakes agents together on
   *  window boundaries, so their model calls run in parallel (src/sim/clock.ts): needed for large
   *  populations, at the cost of each wake-up being up to windowMs late. */
  twin: z.object({ windowMs: z.number().int().min(0).default(0) }).optional(),
  /** The spread of a skill from one holder (src/sim/diffusion.ts): no teacher, everyone tested at the end. */
  diffusion: Diffusion.optional(),
  /** A transmission chain (src/sim/chain.ts): a rule passed A → B → C, each link tested alone. Text twin only. */
  chain: Chain.optional(),
  /** A course (src/sim/course.ts, docs/course.md): lessons, practice, talk, reading, rests and tests in any order. Text twin only. */
  course: Course.optional(),
  /** One test of the battery (src/battery/, docs/battery.md), from one person alone to a society. Text twin only. */
  battery: Battery.optional(),
  /** Mood as state (src/sim/mood.ts): agents report their energy out of turn; others near them may see it. */
  mood: Mood.optional(),
  /** Named areas: boxes in blocks relative to the placement centre (x1..x2, z1..z2, optionally y1..y2
   *  above the ground), or named rooms of the schematic buildings (src/world/buildings.ts, ZoneSpec).
   *  With beacons, each carries a room tag at its centre. */
  zones: z.array(ZoneSpec).default([]),
  /** Parametric buildings on zones, and the Place line telling agents where they are (docs/buildings.md). */
  buildings: Buildings.optional(),
  /** Digital beacons (src/world/beacons.ts): every agent wears a proximity name tag and every zone
   *  has a room tag. Defaults follow the real tags: a scan every 7 s, contacts with people kept at
   *  −80 dBm and above, with rooms at −100. Written to beacons.csv, beacons-truth.csv, beacons.log. */
  beacons: z.object({
    scanSeconds: z.number().min(1), rssiAt1m: z.number(), pathLossExponent: z.number().min(1),
    wallDb: z.number().min(0), noiseDb: z.number().min(0),
    personThresholdDbm: z.number(), roomThresholdDbm: z.number(),
    talkWindowSeconds: z.number().min(1), talkBlocks: z.number().min(1),
  }).partial().optional(),
  /** Days with nights between them: reflection, forgetting, a wipe for controls (src/sim/days.ts). */
  days: Days.optional(),
  /** Incentives: a currency, rules that pay for what the world grades, pay and buy (src/sim/economy.ts). */
  economy: Economy.optional(),
  /** Survey questions agents answer out of turn (src/sim/probes.ts). */
  probes: z.array(Probe).default([]),
  /** Rules on roles, speech, zones and time (src/sim/institution.ts, docs/institutions.md). */
  institution: Institution.optional(),
  /** A team project, the jigsaw classroom: teams, pieces, and a reward when a team shows what it made (src/sim/project.ts). */
  project: Project.optional(),
  /** Every student tested alone on an invented rule before the first day and after the last (src/sim/exam.ts, docs/exam.md). Text twin only. */
  exam: Exam.optional(),
  /** The food bar, drained by the clock and filled by a meal in the meal period's room (src/sim/hunger.ts). */
  hunger: Hunger.optional(),
  /** Patches of the grounds outside the buildings, where students gather a quest's materials (src/world/grounds.ts). */
  grounds: Grounds.optional(),
  /** Agents who live on across runs, from SIM_HOME/lives (src/sim/lives.ts, docs/memory.md). */
  lives: Lives.optional(),
  /** The open world: natural land, real hunger and nights, a death is final (src/sim/wild.ts, docs/wild.md). Minecraft only. */
  wild: Wild.optional(),
}).transform((s, ctx) => {
  if (!s.population) return s;
  const problems = populationProblems(s.population, s.agents.length);
  for (const message of problems) ctx.addIssue({ code: "custom", path: ["population"], message });
  return problems.length ? z.NEVER : { ...s, agents: drawPopulation(s.population, s.agents, s.humans) };
}).superRefine((s, ctx) => {
  if (new Set(s.agents.map((a) => a.name)).size !== s.agents.length) ctx.addIssue({ code: "custom", path: ["agents"], message: "two agents share a name" });
  const names = s.agents.map((a) => a.name);
  const tt = s.institution?.timetable.length ? { seconds: s.institution.timetable.reduce((n, p) => n + p.seconds, 0), repeat: s.institution.repeat, rooms: tourStops(s.institution.timetable).length } : undefined;
  if (s.days) for (const message of daysProblems(s.days, { teach: !!s.teach, commons: !!s.commons, budgetSeconds: s.budget.seconds, timetable: tt, names: [...names, ...s.humans], rooms: () => scenarioRoomNames(s.buildings) })) ctx.addIssue({ code: "custom", path: ["days"], message });
  for (const h of s.humans) if (names.includes(h)) ctx.addIssue({ code: "custom", path: ["humans"], message: `${h} is both an agent and a person` });
  for (const p of s.probes) for (const n of p.agents ?? []) if (!names.includes(n)) ctx.addIssue({ code: "custom", path: ["probes"], message: `probe ${p.id} asks ${n}, who is not one of the agents` });
  if (new Set(s.probes.map((p) => p.id)).size !== s.probes.length) ctx.addIssue({ code: "custom", path: ["probes"], message: "two probes share an id" });
  if (s.teach) for (const message of teachProblems(s.teach, s.agents.map((a) => a.name), s.budget.seconds)) ctx.addIssue({ code: "custom", path: ["teach"], message });
  if (s.diffusion) for (const message of diffusionProblems(s.diffusion, s.agents.map((a) => a.name), s.budget.seconds)) ctx.addIssue({ code: "custom", path: ["diffusion"], message });
  if (s.economy) for (const message of economyProblems(s.economy, [...names, ...s.humans], { teach: !!s.teach, teacher: s.teach?.teacher, diffusion: !!s.diffusion, project: !!s.project })) ctx.addIssue({ code: "custom", path: ["economy"], message });
  if (s.chain) for (const message of chainProblems(s.chain, s.agents.map((a) => a.name), s.budget.seconds)) ctx.addIssue({ code: "custom", path: ["chain"], message });
  if (s.mood) for (const message of moodProblems(s.mood, s.probes.map((p) => p.id))) ctx.addIssue({ code: "custom", path: ["mood"], message });
  if (s.course) for (const message of courseProblems(s.course, s.agents, s.budget.seconds)) ctx.addIssue({ code: "custom", path: ["course"], message });
  if (s.battery) {
    for (const message of batteryProblems(s.battery, names, s.budget.seconds)) ctx.addIssue({ code: "custom", path: ["battery"], message });
    for (const k of ["days", "institution", "project", "exam", "hunger"] as const) if (s[k]) ctx.addIssue({ code: "custom", path: [k], message: `${k} is not combined with a test of the battery` });
  }
  if (s.course && s.days) ctx.addIssue({ code: "custom", path: ["days"], message: "days are not combined with a course: its steps are the run's phases (a rest lets time pass)" });
  if ([s.teach, s.commons, s.diffusion, s.chain, s.course, s.battery].filter(Boolean).length > 1) ctx.addIssue({ code: "custom", path: ["teach"], message: "a scenario has one of a grove, a teach-skill task, a diffusion, a chain, a course or a test of the battery, not several" });
  for (const message of wildProblems(s)) ctx.addIssue({ code: "custom", path: ["wild"], message });
  for (const n of s.mind.think?.agents ?? []) if (!names.includes(n)) ctx.addIssue({ code: "custom", path: ["mind", "think"], message: `${n} is not one of the scenario's agents` });
  if (s.mind.sleep && !s.mind.stream) ctx.addIssue({ code: "custom", path: ["mind", "sleep"], message: "sleep works on the memory stream: it needs mind.stream" });
  if (s.mind.sleep && !s.days && !s.wild && !(s.battery && hasNight(s.battery))) ctx.addIssue({ code: "custom", path: ["mind", "sleep"], message: "nobody sleeps here: it needs days, the open world, or a test of the battery with a night" });
  if (s.lives) for (const message of livesProblems(s.lives, names, s.humans)) ctx.addIssue({ code: "custom", path: ["lives"], message });
  if (s.institution) for (const message of institutionProblems(s.institution, { agents: names, humans: s.humans, zones: s.zones.map((z) => z.name), phased: !!(s.teach || s.diffusion || s.chain || s.course), days: !!s.days, budgetSeconds: s.budget.seconds, rooms: () => scenarioRoomNames(s.buildings) })) ctx.addIssue({ code: "custom", path: ["institution"], message });
  if (s.project) for (const message of projectProblems(s.project, { periods: s.institution?.timetable.map((p) => p.name) ?? [], rooms: () => scenarioRoomNames(s.buildings) })) ctx.addIssue({ code: "custom", path: ["project"], message });
  if (s.exam) for (const message of examProblems(s.exam, { agents: [...names, ...s.humans], institution: s.institution, days: s.days, budgetSeconds: s.budget.seconds })) ctx.addIssue({ code: "custom", path: ["exam"], message });
  if (s.hunger) for (const message of hungerProblems(s.hunger, { timetable: s.institution?.timetable ?? [], shop: s.economy?.shop })) ctx.addIssue({ code: "custom", path: ["hunger"], message });
  if (s.grounds) for (const message of groundsProblems(s.grounds, s.zones)) ctx.addIssue({ code: "custom", path: ["grounds"], message });
  if (s.buildings) for (const message of buildingsProblems(s.buildings, s.zones)) ctx.addIssue({ code: "custom", path: ["buildings"], message });
  for (const message of zoneProblems(s.zones, s.buildings)) ctx.addIssue({ code: "custom", path: ["zones"], message });
  if (new Set(s.zones.map((z) => z.name)).size !== s.zones.length) ctx.addIssue({ code: "custom", path: ["zones"], message: "two zones share a name" });
});
export type Scenario = z.infer<typeof Scenario>;

/** A run's scenario as its manifest recorded it: a run recorded before mind.heardChars showed all it
 *  heard, one recorded before mind.seenChars the first SEEN_BEFORE_CAP sightings, one recorded before
 *  mind.promptChars every remembered step, one recorded before speechCharsPerSecond spoke in no time, so
 *  its prompts and its clock, and a branch's or a dataset's replay of them, stay as they were. */
export function recordedScenario(raw: unknown): Scenario {
  const r = raw as Record<string, unknown> & { mind?: Record<string, unknown> };
  return Scenario.parse({ speechCharsPerSecond: null, ...r, mind: { heardChars: null, seenChars: null, promptChars: null, ...r.mind } });
}

/**
 * Reads a scenario file, with overrides "path=value" (e.g. "teach.condition=manual",
 * "teach.seed=3"; the value is read as JSON, else as text), so one file serves an experiment's
 * conditions. A key into a list is a position or, where its items have names, a name
 * ("course.steps.lesson.mode=show"). With overrides the hash is of the scenario as run, and the manifest holds it whole.
 */
export function loadScenario(path: string, overrides: string[] = []): { scenario: Scenario; sha256: string } {
  const raw = readFileSync(path, "utf8");
  if (!overrides.length) return { scenario: Scenario.parse(JSON.parse(raw)), sha256: createHash("sha256").update(raw).digest("hex") };
  const obj = JSON.parse(raw) as Record<string, unknown>;
  for (const o of overrides) applyOverride(obj, o);
  const final = JSON.stringify(obj);
  return { scenario: Scenario.parse(obj), sha256: createHash("sha256").update(final).digest("hex") };
}

/** The key of a path's step in a list: its index, or the element of that name or kind ("timetable.lunch", "earn.wage"). */
function listKey(at: unknown, k: string, o: string): string {
  if (!Array.isArray(at) || /^\d+$/.test(k)) return k;
  const named = (f: "name" | "kind") => at.findIndex((x) => (x as Record<string, unknown> | null)?.[f] === k);
  const i = named("name") >= 0 ? named("name") : named("kind");
  if (i < 0) throw new Error(`${o}: the list has no ${k}`);
  return String(i);
}

/** One override, "path=value" (the value read as JSON, else as text; null deletes, and takes an element out of a list), applied in place. */
export function applyOverride(obj: Record<string, unknown>, o: string): void {
  const eq = o.indexOf("=");
  if (eq < 1) throw new Error(`an override is path=value, not ${o}`);
  const keys = o.slice(0, eq).split("."), text = o.slice(eq + 1);
  let value: unknown;
  try { value = JSON.parse(text); } catch { value = text; }
  let at = obj;
  for (const step of keys.slice(0, -1)) {
    const k = listKey(at, step, o);
    if (typeof at[k] !== "object" || at[k] === null) throw new Error(`${o}: the scenario has no ${k}`);
    at = at[k] as Record<string, unknown>;
  }
  const last = listKey(at, keys.at(-1)!, o);
  if (value !== null) at[last] = value; else if (Array.isArray(at)) at.splice(Number(last), 1); else delete at[last];
}

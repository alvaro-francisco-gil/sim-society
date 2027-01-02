import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { Action, ActionName, SKILL_ACTIONS, withActions, withRooms } from "../agent/actions.js";
import { LlmMind, MindPart } from "../agent/mind.js";
import { MemoryStream, StreamState } from "../agent/memory-stream.js";
import { sleep as sleepNight } from "../agent/sleep.js";
import { Done, SkillLibrary, SkillsState } from "../agent/skills.js";
import { Notebook } from "../agent/notebook.js";
import { PeopleMemory, PeopleState, whenWords } from "../agent/people-memory.js";
import { Observation } from "../agent/observation.js";
import { LlmBackend } from "../llm/backend.js";
import { contentWords } from "./words.js";
import { CallCapReached } from "../llm/call-cap.js";
import { Clock, realClock } from "./clock.js";
import { night as nightPhase, withDays } from "./days.js";
import { rng } from "./teach.js";
import { tourPhases } from "./presentation.js";
import { Bank, economyActions } from "./economy.js";
import { RunLog } from "./log.js";
import { SelfReport, probeTimes, writeSelfReports } from "./probes.js";
import { Demeanours, MOOD_PROBE_ID, moodProbe } from "./mood.js";
import { SEEN_BEFORE_CAP, Scenario, speakingMs } from "./scenario.js";
import { SkillGrades } from "./skill-grades.js";
import { InstitutionRules, type Outfit, timetablePhases } from "./institution.js";
import { type Hand, ProjectRules } from "./project.js";
import type { PlacedPatch, Refill } from "../world/grounds.js";
import { SMELT_SECONDS } from "../world/recipes.js";
import { EXAM_STEPS, type ExamRoom, ExamRules } from "./exam.js";
import { type FoodBars, HungerRules, listFood } from "./hunger.js";
import { FOOD_POINTS, FULL, foodIn } from "../world/food.js";
import { LifeState, RunLives } from "./lives.js";
import type { Zone } from "../world/beacons.js";
import { PlacedBuilding, type PlacedRoom, describePlace, namedRoomsOf, roomAt, roomNameAt, roomWords, roomsLine } from "../world/buildings.js";
import { WELL } from "../world/wild.js";
import type { AdapterRecord } from "../generations/lineage.js";

export interface ActionResult {
  ok: boolean;
  message: string;
  /** For a public message under hearing by distance: the agents it reached. */
  heard?: string[];
  /** A turn that changed nothing (`pnpm sim arrivals` counts them): a walk already under way, a note already written. */
  wasted?: "on the way" | "already there" | "already written" | "nothing new" | "restates" | "said already";
  /** A collect: each block broken and where (src/world/grounds.ts), so a run shows none was a building's. */
  gathered?: { block: string; x: number; y: number; z: number }[];
}

/** What the runner needs from a world, per agent. Minecraft is one implementation. */
export interface Body {
  readonly name: string;
  observe(last?: ActionResult): Observation;
  /** keepWalking: a walk out of time reports but goes on (toward the next period's room once the bell rang). */
  execute(a: Action, timeoutMs: number, o?: { keepWalking?: boolean }): Promise<ActionResult>;
  quit(): void;
  /** Drops what was heard and seen but not yet observed, at the start of a phase. */
  forget?(): void;
  /** Where the body stands now (its feet), without observing: an institution's closed zones, the room it is in. */
  where?(): { x: number; y: number; z: number };
  /** The block under its feet (a Place line's ground). */
  ground?(): string;
  /** Its food bar as the world has it now (hunger: src/sim/hunger.ts). */
  food?(): number;
  /** Where a walk still going on is headed (one out of its action's time that goes on toward the bell's room). */
  walkingTo?(): { x: number; y: number; z: number } | undefined;
}

/**
 * A stretch of a run with its own agents, instructions and actions: a test, a lesson. A scenario
 * without phases is one phase of every agent until the budget is spent.
 */
export interface Phase {
  name: string;
  seconds: number;
  /** Who acts in this phase; the others wait. */
  agents: string[];
  /** What each agent is told for this phase, on top of the scenario's world. */
  brief?: (agent: string) => string | undefined;
  /** What each agent may do in this phase. */
  actions?: (agent: string) => readonly ActionName[] | undefined;
  /** Keep the recent steps from the phase before; by default only the notebook carries over. */
  keepMemory?: boolean;
  /** Arranges the world before the phase (moves agents, clears pads), and reads it after. */
  before?: () => Promise<void>;
  after?: () => Promise<void>;
  /** Announced by the world as the phase starts, after what agents had not yet heard is dropped. */
  opening?: string;
  /** A night between days (src/sim/days.ts): no agent acts; reflection and forgetting happen. */
  night?: { day: number; of: number };
  /** An exam (src/sim/exam.ts): each agent sees its pad and its notebook and nothing else, and gets back its recent steps after. */
  exam?: true;
  /** Held whole though the budget is spent: the last exam, which every number of the run rests on. */
  always?: true;
  /** The passing bell: `seconds` before the phase ends, ring() opens what comes next and returns what the World says. */
  bell?: { seconds: number; ring: () => string };
  /** Each agent's Timetable line at a step (now and the phase's end, in ms). */
  schedule?: (now: number, endsAt: number) => string | undefined;
  /** Written in every acting agent's notebook as the phase ends: what a presentation day shows (src/sim/presentation.ts). */
  remember?: string;
  /** Nobody acts: the time passes, and `agents` start the next phase as after any other (a course's rest). */
  idle?: boolean;
  /** As the phase ends, each of these agents is asked once, out of turn, to write what it knows; the answer replaces its notebook. */
  writeUp?: { agents: string[]; question: string; maxChars: number };
  /** Written in each acting agent's notebook as the phase starts, word for word. */
  notes?: (agent: string) => string | undefined;
  /** What the world does part way through, `at` seconds after the phase starts (0: before anyone acts). */
  cues?: { at: number; run: () => void }[];
  /** Before anyone acts freely, each agent of each group is asked in turn, out of turn, for one message, and says it. */
  round?: { groups: string[][]; question: string };
  /** Log each acting agent's notebook as the phase starts, in the phase event. */
  logNotebooks?: boolean;
}

/** The open world's people (src/sim/village-rules.ts): what each knows of itself, and the actions the world answers. */
export interface VillageSide {
  /** World lines only this one is told. */
  lines(name: string, o?: Observation): string[];
  /** One who is not in the world just now: it neither sees nor acts until it is back. */
  away?(name: string): boolean;
  /** The answer to an action the body cannot do alone; undefined when it is the body's. */
  act(name: string, a: Action, o: Observation): ActionResult | undefined;
  /** What it wants and goes without, as it feels it. */
  feels?(name: string, o: Observation): string[];
  /** Whether one lies asleep, as anyone near can see. */
  asleep?(name: string): boolean;
  /** An action of its went well, and what came of it. */
  did?(name: string, a: Action, r: ActionResult): void;
  /** How any action of its went, well or not, and when (ms). */
  tried?(name: string, a: Action, r: ActionResult, t: number): void;
  /** Actions one cannot take just now, and is not offered. */
  heldBack?(name: string): readonly ActionName[];
}

export interface RunOptions {
  scenario: Scenario;
  scenarioSha256: string;
  backend: LlmBackend;
  /** Agents who think with another backend than the run's (a teacher of another model family). */
  agentBackends?: Record<string, LlmBackend>;
  bodies: Body[];
  log: RunLog;
  runId: string;
  seed: number;
  /** When the run began (Minecraft: before the first join): the log's time origin. The budget counts from run_start. */
  t0: number;
  world: Record<string, unknown>;   // world facts for the manifest (version, seed...)
  /** The run's phases, in order; one phase of every agent when absent. */
  phases?: Phase[];
  /** The run's clock: the wall clock (Minecraft) unless given (the text twin's virtual clock). */
  clock?: Clock;
  /** The world says something every agent hears, from "World" (days, nights). */
  /** What the World says to everyone. kind "schedule": a period begins, the bell, the night, which people with the
   *  kit's panels already see on screen (src/sim/minecraft-run.ts). */
  announce?: (text: string, kind?: "schedule") => void;
  /** Steers a run from outside its loops: agents removed part way (a counterfactual branch,
   *  src/sim/branch.ts), and a hook the runner fills to read every agent's state (a checkpoint). */
  control?: RunControl;
  /** Wraps each agent's backend (the text twin records every reply; a branch replays them). */
  wrapBackend?: (agent: string, b: LlmBackend) => LlmBackend;
  /** More facts for the manifest (a branch's parent and change). */
  manifestExtra?: Record<string, unknown>;
  /** The scenario's zones in world coordinates (an institution closes them). */
  zones?: Zone[];
  /** People in the run, held to the same bank and rules as the agents (src/sim/people.ts). */
  people?: PeopleSide;
  /** Buildings at their world places: each agent's observation says where it is (src/world/buildings.ts). */
  buildings?: PlacedBuilding[];
  /** Moves an agent or a person to a spot at once (its feet there): home as a night falls (src/sim/days.ts). */
  moveTo?: (name: string, p: { x: number; y: number; z: number }) => void | Promise<void>;
  /** Hands items to an agent or a person and takes others back: a team project's pieces (src/sim/project.ts). */
  hand?: Hand;
  /** The grounds' patches as placed (src/world/grounds.ts): where a team's missing piece is gathered, and the shelf's field guide. */
  grounds?: PlacedPatch[];
  /** Puts back every block of the grounds gathered since they were laid, as each night falls, never where someone stands. */
  refillGrounds?: () => Refill | Promise<Refill>;
  /** Dresses an agent or a person in their role's outfit (the institution's outfits), once every role is set. */
  dress?: (name: string, outfit: Outfit) => void;
  /** The exam's pads (src/sim/exam.ts). */
  examRoom?: ExamRoom;
  /** The food bars and food of the world: hunger (src/sim/hunger.ts). */
  foodBars?: FoodBars;
  /** The open world's people (src/sim/village-rules.ts). */
  village?: VillageSide;
}

/** What the runner needs from the people in a run: who they are, and where to hand its bank and rules. */
export interface PeopleSide {
  names: string[];
  /** The run's bank and rules, as soon as they exist and before any role is set. */
  attach(bank: Bank | undefined, inst: InstitutionRules | undefined, project?: ProjectRules, hunger?: HungerRules, exam?: ExamRules): void;
  /** The people's answers to the institution's chosen-role question, by name (unanswered: absent). */
  choose(question: string, options: string[], who: string[]): Promise<Record<string, string>>;
  /** Every role is set: the people are told theirs. */
  ready(): void;
}

/** See RunOptions.control. */
export interface RunControl {
  /** Agents who have left: each stops at its next step and takes part in no later phase. */
  removed: Set<string>;
  /** Filled by runScenario: every agent's mind, notebook and tally, as plain data. */
  agentsState?: () => unknown[];
  /** Filled by runScenario: saves every life as it is now, before the run ends (a game with people, at each sunrise). */
  saveLives?: () => void;
}

export interface AgentSummary {
  name: string; steps: number; actions: Record<string, number>; failedActions: number;
  noDecision: number;
  /** Steps whose model call was refused or failed (a prompt past the served context, a server gone): no action. */
  llmErrors: number;
  llmCalls: number; llmMs: number; inputTokens: number; outputTokens: number;
  finalInventory: Record<string, number>;
}

function git(...args: string[]): string {
  try { return execFileSync("git", args, { encoding: "utf8", cwd: import.meta.dirname, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return "unknown"; }
}

/** Writing takes a moment, as it does for a person: a note that cost nothing was written in a
 *  loop (Qwen3-4B students wrote one about every second, the same line again and again). */
export const NOTE_MS = 2000;
/** What an action an institution refuses costs: without it a refused agent tries again at once. */
export const REFUSED_MS = 1000;
/** After this many refused repeats in a row the notebook is put away for NOTES_AWAY_MS. */
export const REPEATS_BEFORE_AWAY = 2;
export const NOTES_AWAY_MS = 30_000;
/** Paying or buying takes a moment, as handing over money does. */
export const TRADE_MS = 1000;
/** The longest a walk into a room by name may take, whatever the scenario's action timeout: crossing a
 *  campus and its stairs took longer than 20 s (the walk back down to dorm-1, 2026-12-19). A period's end still stops it. */
export const ROOM_WALK_SECONDS = 90;
/** How many times a walk into a room is started, when the pathfinder gives up part way (2026-12-20). */
export const ROOM_WALK_TRIES = 3;

/** Reading the shelf of recipe books takes a while, as studying does. */
export const STUDY_MS = 5000;

/** The longest a sleep may last: Minecraft's night, with the walk to the bed. */
export const NIGHT_MS = 620_000;
/** How many calls in a row, for each agent there is, may go unanswered in a village before its run is given up. */
export const UNANSWERED_PER_AGENT = 3;

/** Per agent: refused repeats in a row, and until when its notebook is put away. */
export interface NoteState { repeats: number; awayUntil: number }

/** A note the same as one already in the notebook, but for case, spacing and the full stop. */
const sameNote = (a: string, b: string) => { const k = (x: string) => x.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.!]+$/, ""); return k(a) === k(b); };

/** Agents looped on the same two or three lines (about 60 notes each in a diffusion test,
 *  2026-12-05), and refusing a repeat alone did not stop them: each refusal still cost a turn and
 *  the note's time. So a note already in the notebook is refused after its time is spent, and a second
 *  in a row puts the notebook away for a while, which the agent is told. */
/** At least this share of a note's words found in a line shown every turn, and the note says nothing new. */
export const RESTATES_SHARE = 0.75;

/**
 * Which line shown every turn a note only restates ("We need to go to classroom-3 for our project" beside "your team
 * works in classroom-3"), or undefined. Of 282 notes in a campus run (20261221-121946), 17 were such.
 */
export function restates(text: string, shown: { project?: string; schedule?: string }): "Project" | "Timetable" | undefined {
  const words = contentWords(text);
  if (words.length < 2) return undefined;
  for (const [name, line] of [["Project", shown.project], ["Timetable", shown.schedule]] as const) {
    if (!line) continue;
    const there = new Set(contentWords(line));
    if (words.filter((w) => there.has(w)).length / words.length >= RESTATES_SHARE) return name;
  }
  return undefined;
}

/** Why a note was not written. */
export type NoteRefused = "already written" | "restates" | "notebook away" | "no notebook";
const REFUSED_WORDS: Record<NoteRefused, string> = {
  "already written": "already in your notebook", restates: "that line is shown every turn", "notebook away": "your notebook is put away", "no notebook": "you have no notebook",
};

/** Whether a note may be written now, and writes it if so: the checks a note action and a note beside an action share. */
function writeNote(notebook: Notebook | undefined, text: string, clock: Clock, st: NoteState, shown: { project?: string; schedule?: string }): { result: ActionResult; refused?: NoteRefused } {
  if (!notebook) return { refused: "no notebook", result: { ok: false, message: "you have no notebook" } };
  if (clock.now() < st.awayUntil)
    return { refused: "notebook away", result: { ok: false, message: `your notebook is put away for ${Math.ceil((st.awayUntil - clock.now()) / 1000)} more seconds, because you kept writing what it already says; talk, act or wait instead` } };
  const line = restates(text, shown);
  if (line) {
    const away = ++st.repeats >= REPEATS_BEFORE_AWAY;
    if (away) { st.repeats = 0; st.awayUntil = clock.now() + NOTES_AWAY_MS; }
    return { refused: "restates", result: { ok: false, wasted: "restates", message: `not written: your ${line} line is shown every turn, so you need not note it${away ? `; you put the notebook away for ${NOTES_AWAY_MS / 1000} seconds` : "; talk, act or wait instead"}` } };
  }
  if (notebook.entries.some((e) => sameNote(e, text))) {
    if (++st.repeats >= REPEATS_BEFORE_AWAY) {
      st.repeats = 0;
      st.awayUntil = clock.now() + NOTES_AWAY_MS;
      return { refused: "already written", result: { ok: false, wasted: "already written", message: `already written: that is in your notebook; you put the notebook away for ${NOTES_AWAY_MS / 1000} seconds` } };
    }
    return { refused: "already written", result: { ok: false, wasted: "already written", message: "already written: that is in your notebook, and writing it again changes nothing; talk, act or wait instead" } };
  }
  st.repeats = 0;
  return { result: { ok: true, message: `you wrote in your notebook (${notebook.add(text)} notes)` } };
}

/** The note action: a turn of its own, which takes NOTE_MS (a put-away notebook is said at once). */
async function write(notebook: Notebook | undefined, text: string, until: number, clock: Clock, st: NoteState, shown: { project?: string; schedule?: string } = {}): Promise<ActionResult> {
  if (notebook && clock.now() >= st.awayUntil) await clock.sleep(Math.max(0, Math.min(NOTE_MS, until - clock.now())));
  return writeNote(notebook, text, clock, st, shown).result;
}

/** A note beside an action (mind.notes "beside"): written under the note action's checks, in no time of its own. The
 *  action's result says what became of it; a refused note leaves the action as it went. */
export function noteBeside(r: ActionResult, notebook: Notebook | undefined, text: string, clock: Clock, st: NoteState, shown: { project?: string; schedule?: string } = {}): { result: ActionResult; refused?: NoteRefused } {
  const { refused } = writeNote(notebook, text, clock, st, shown);
  const said = refused ? `; note not written: ${REFUSED_WORDS[refused]}` : `; you wrote it in your notebook (${notebook!.entries.length} notes)`;
  return { result: { ...r, message: `${r.message}${said}` }, ...(refused ? { refused } : {}) };
}

/** A walk into a room asked for again, when one is in it or a walk there is still going on: it changes nothing, and is
 *  said so at once instead of walking (37 % of one campus run's turns were go_to_room, most re-asking a walk under way). */
export function walkAgain(room: PlacedRoom, inRoom: boolean, going: { x: number; y: number; z: number } | undefined): ActionResult | undefined {
  if (inRoom) return { ok: true, wasted: "already there", message: `you are already in ${roomWords(room)}` };
  const e = room.entry;
  if (going && Math.floor(going.x) === e.x && Math.floor(going.y) === e.y && Math.floor(going.z) === e.z)
    return { ok: true, wasted: "on the way", message: `you are already on your way to ${roomWords(room)} and still walking there: do something else meanwhile` };
  return undefined;
}

/** A wasted turn's result as mind.wastedTurns "told" says it: the turn changed nothing, how many in a row, do something else. */
export function tellWasted(r: ActionResult, inRow: number): ActionResult {
  return r.wasted ? { ...r, message: `${r.message}. That turn changed nothing${inRow > 1 ? `, the ${inRow}${inRow === 2 ? "nd" : inRow === 3 ? "rd" : "th"} in a row` : ""}: choose a different action now` } : r;
}

/** The LoRA adapters agents think with, per agent: the run's place in a lineage of generations. */
function adapters(o: RunOptions): { adapters?: Record<string, AdapterRecord> } {
  const per = o.bodies.flatMap((b) => { const a = (o.agentBackends?.[b.name] ?? o.backend).adapter; return a ? [[b.name, a] as const] : []; });
  return per.length ? { adapters: Object.fromEntries(per) } : {};
}

/** Runs every agent's loop (observe, decide, act) in parallel until the budget is spent. */
export async function runScenario(o: RunOptions): Promise<AgentSummary[]> {
  const { scenario: s, log } = o;
  const clock = o.clock ?? realClock;
  // Lives sit beside the runs folder: SIM_HOME/lives next to SIM_HOME/runs (src/sim/lives.ts).
  const runsDir = dirname(log.dir);
  const lives = s.lives ? new RunLives(s.lives, s.agents.map((a) => a.name), join(dirname(runsDir), "lives"), runsDir) : undefined;
  const manifest = {
    runId: o.runId, scenarioId: s.id, scenarioSha256: o.scenarioSha256, scenario: s,
    backend: o.backend.id, seed: o.seed,
    ...(o.agentBackends ? { agentBackends: Object.fromEntries(Object.entries(o.agentBackends).map(([n, b]) => [n, b.id])) } : {}),
    ...adapters(o),
    code: { commit: git("rev-parse", "HEAD"), dirty: git("status", "--porcelain") !== "" },
    world: o.world, node: process.version, startedAt: new Date(o.t0).toISOString(),
    clock: o.clock && o.clock !== realClock ? "virtual" : "wall",
    ...(lives ? { lives: lives.manifest() } : {}),
    ...o.manifestExtra,
  };
  log.writeJson("manifest.json", manifest);
  // The budget counts from here, once joining, building, staging and placing are done (Álvaro, 2026-12-09).
  const start = clock.now(), deadline = start + s.budget.seconds * 1000;
  log.event({ type: "run_start", runId: o.runId, budgetSeconds: s.budget.seconds, setupMs: start - o.t0 });

  const people = o.people?.names ?? [];
  const inst = s.institution ? new InstitutionRules(s.institution, o.zones ?? [], (e) => log.event(e), () => clock.now() - o.t0) : undefined;
  const days = (inst && timetablePhases(inst, [...o.bodies.map((b) => b.name), ...people], s.budget.seconds, s.actions, s.days)) ?? withDays(s.days, o.phases, o.bodies.map((b) => b.name));
  const announce = o.announce ?? (() => {});
  // The economy, when the scenario has one: balances, earning rules, pay and buy (src/sim/economy.ts).
  const bank = s.economy ? new Bank(s.economy, [...o.bodies.map((b) => b.name), ...people], log) : undefined;
  // Offered on top of whatever a scenario, phase or role offers: an economy's pay and buy, a skill library's actions.
  const alwaysOffered: ActionName[] = [...(s.economy ? economyActions(s.economy) : []), ...(s.mind.skills ? SKILL_ACTIONS : []), ...(s.hunger ? ["eat" as const] : []), ...(s.project?.shelf ? ["study" as const] : [])];
  if (inst) inst.alwaysOffered = alwaysOffered;
  // Named rooms of the described buildings: listed to every agent, and walked into by name (go_to_room).
  const rooms = namedRoomsOf(o.buildings ?? []), roomList = rooms.size ? roomsLine(rooms.keys()) : undefined;
  const findRoom = (name: string) => rooms.get(name.trim().toLowerCase().replace(/\s+/g, "-"));
  if (inst && rooms.size) inst.roomEntry = (name) => findRoom(name)?.room.entry;
  // The presentation day: a tour of the timetable's rooms, then a night, then day 1 (src/sim/presentation.ts).
  const tour = s.days?.presentation && inst ? tourPhases({
    timetable: inst.inst.timetable, rooms: new Map([...rooms].map(([n, r]) => [n, r.room])), agents: [...o.bodies.map((b) => b.name), ...people],
    leads: () => ({ role: inst.inst.lead, names: [...inst.roles].filter(([, r]) => r === inst.inst.lead).map(([n]) => n) }),
    say: (text) => announce(text), log: (e) => log.event(e),
  }) : [];
  const toured = tour.length && days ? [...tour, nightPhase(0, s.days!.count), ...days] : days;
  // Exams: every student alone on an invented rule, before the first day and after the last (src/sim/exam.ts).
  if (s.exam && !o.examRoom) throw new Error("this world has no pads for an exam");
  const exam = s.exam ? new ExamRules(s.exam, o.examRoom!, (e) => log.event(e as { type: "world" })) : undefined;
  const phases = exam && toured ? exam.phases(toured) : toured;
  // Homes: each moved into its room as the run starts and as each night falls. A home the world cannot find stops the run.
  const homes = Object.entries(s.days?.homes ?? {}).map(([who, room]) => {
    const found = findRoom(room);
    if (!found) throw new Error(`${who}'s home ${room} is not a room of this world (named rooms come with a described schematic building)`);
    if (!o.moveTo) throw new Error("this world cannot move anyone home");
    return { who, room, entry: found.room.entry };
  });
  const goHome = async (when: string): Promise<void> => {
    for (const h of homes) if (!removed.has(h.who)) {
      await o.moveTo!(h.who, h.entry);
      log.event({ type: "home", agent: h.who, room: h.room, when, at: h.entry });
    }
  };
  if (s.institution?.convene.length && !o.moveTo) throw new Error("this world cannot move anyone to a period's room");
  const convene = async (names: string[]): Promise<void> => {
    for (const n of names) {
      const room = inst?.convenedTo(n), entry = room && findRoom(room)?.room.entry;
      if (!entry) continue;
      await o.moveTo!(n, entry);
      log.event({ type: "institution", kind: "convened", agent: n, room, at: entry });
    }
  };
  const homeOf = new Map(homes.map((h) => [h.who, h.room]));
  const offer = (list: readonly ActionName[] | undefined) => {
    const l = withActions(list, alwaysOffered);
    return rooms.size ? withRooms(l) : l;
  };
  // A team project: teams of the project's role, pieces dealt as its period starts, a reward when one is shown (src/sim/project.ts).
  if (s.project && !o.hand) throw new Error("this world cannot hand out a project's pieces");
  const project = s.project && inst ? new ProjectRules(s.project, log, o.hand!, (n) => inst.roleOf(n), () => clock.now() - o.t0) : undefined;
  if (project) project.grounds = o.grounds ?? [];
  // People first: they are dealt into teams first, so each person is in a team of agents.
  const peopleFirst = [...people, ...o.bodies.map((b) => b.name)];
  // Hunger: every food bar drained as a period starts, filled by eating the meal handed out in its room (src/sim/hunger.ts).
  if (s.hunger && !o.foodBars) throw new Error("this world cannot hold a food bar");
  const mealRoom = s.hunger && s.institution?.timetable.find((p) => p.name === s.hunger!.meal)?.room;
  const hunger = s.hunger && mealRoom ? new HungerRules(s.hunger, mealRoom, peopleFirst, log, o.foodBars!,
    Object.fromEntries((s.economy?.shop ?? []).flatMap((x) => (x.food ? [[x.item, x.food]] : []))), () => clock.now() - o.t0) : undefined;
  const roomOf = (p: { x: number; y?: number; z: number } | undefined) => roomNameAt(o.buildings ?? [], p);
  o.people?.attach(bank, inst, project, hunger, exam);
  // Survey probes, and mood reports as one more (src/sim/mood.ts); with visible mood, others see each agent's last report.
  const probes = [...s.probes, ...(s.mood ? [moodProbe(s.mood)] : [])];
  const looks = new Demeanours();
  // In a task that grades its goal, a skill waits for the test that backs it up (src/sim/skill-grades.ts).
  const grades = s.mind.skills ? SkillGrades.forRun(log, (v) => {
    const a = agents.find((x) => x.body.name === v.agent);
    a?.skills?.resolve(v.name, v.kept, v.why, v.grade, v.held);
    log.event({ type: "skill", agent: v.agent, step: a?.sum.steps, kind: v.kept ? "verified" : "refused", name: v.name, why: v.why, ...(v.grade ? { grade: v.grade } : {}), ...(v.held ? { held: true } : {}) });
  }, (agent) => {
    const a = agents.find((x) => x.body.name === agent);
    a?.skills?.release();
    log.event({ type: "skill", agent, step: a?.sum.steps, kind: "told" });
  }) : undefined;
  const did = (action: Action, r: ActionResult): Done => ({ action, ok: r.ok, message: r.message, ...(grades ? { period: grades.period } : {}) });
  // Every agent's mind, notebook and tally live for the whole run, across phases.
  const agents = o.bodies.map((body, idx) => {
    const persona = s.agents.find((a) => a.name === body.name)!;
    // A returning life starts where it left off; a new one with the persona's notes, its prior knowledge.
    const returning = !!lives?.starts[body.name]?.startSha, life = lives?.state(body.name);
    const notes = returning ? life?.notebook?.notes ?? [] : persona.notes ?? [];
    // A notebook when the agent can write in one, or starts with notes in it.
    const notebook = s.course?.notebook === "none" ? undefined : !s.actions || s.actions.includes("note") || s.mind.notes === "beside" || phases || notes.length ? new Notebook() : undefined;
    if (returning && life?.notebook) notebook!.restore(life.notebook);
    else for (const n of notes) notebook!.add(n);
    const own = o.agentBackends?.[body.name] ?? o.backend;
    const kept = returning ? life?.mind ?? {} : {};
    const skills = s.mind.skills ? new SkillLibrary(s.mind.skills, kept.skills as SkillsState | undefined) : undefined;
    const known = s.mind.people ? new PeopleMemory(body.name, s.mind.people, kept.people as PeopleState | undefined) : undefined;
    if (known) known.when = () => whenWords(phase?.name);
    const stream = s.mind.stream && new MemoryStream(s.mind.stream, kept.stream as StreamState | undefined);
    const parts: MindPart[] = [...(stream ? [stream] : []), ...(skills ? [skills] : []), ...(known ? [known] : [])];
    const mind = new LlmMind(o.wrapBackend ? o.wrapBackend(body.name, own) : own, {
      persona, world: s.world, memorySteps: s.mind.memorySteps, history: s.mind.history, notes: s.mind.notes, examples: s.mind.examples, briefs: s.mind.briefs, heardChars: s.mind.heardChars, seenChars: s.mind.seenChars, promptChars: s.mind.promptChars, temperature: s.mind.temperature,
      thinkTokens: s.mind.think && (s.mind.think.agents?.includes(body.name) ?? true) ? s.mind.think.tokens : undefined, seed: o.seed * 1000 + idx * 100, actions: offer(s.actions), notebook, parts,
    });
    const sum: AgentSummary = { name: body.name, steps: 0, actions: {}, failedActions: 0, noDecision: 0, llmErrors: 0, llmCalls: 0, llmMs: 0, inputTokens: 0, outputTokens: 0, finalInventory: {} };
    // Probes at set times fall due here, and are asked at the agent's next step.
    const due = probes.filter((p) => !p.agents || p.agents.includes(body.name))
      .flatMap((p) => probeTimes(p, s.budget.seconds * 1000).map((t) => ({ t, probe: p })))
      .sort((x, y) => x.t - y.t);
    return { body, mind, notebook, stream, sum, due, skills, done: [] as Done[], notes: { repeats: 0, awayUntil: 0 } as NoteState, last: undefined as ActionResult | undefined, wastedInRow: 0, examSteps: 0 };
  });
  type Agent = (typeof agents)[number];
  // What each life brings into the run, so its replay shows skills and memories kept from earlier runs.
  if (lives) for (const a of agents.filter((x) => lives.has(x.body.name))) {
    const st = lives.state(a.body.name), memories = (st?.mind?.stream as StreamState | undefined)?.memories ?? [];
    log.event({ type: "life", kind: "start", agent: a.body.name, ...lives.starts[a.body.name], brings: {
      notes: st?.notebook?.notes.length ?? 0, memories: memories.length, insights: memories.filter((m) => m.kind === "insight").length,
      skills: (st?.mind?.skills as SkillsState | undefined)?.skills ?? [] } });
  }
  const removed = o.control?.removed ?? new Set<string>();
  const saveLives = () => {
    if (!lives) return [];
    const mind = (a: Agent) => (s.mind.stream || s.mind.skills ? { mind: a.mind.parts() } : {});
    const ends = Object.fromEntries(agents.map((a): [string, LifeState] => [a.body.name, { ...(a.notebook ? { notebook: a.notebook.state() } : {}), ...mind(a) }]));
    return lives.save({ runId: o.runId, scenarioId: s.id, setting: String(o.world.kind ?? "minecraft"), startedAt: manifest.startedAt, endedAt: new Date(clock.now()).toISOString() }, ends);
  };
  if (o.control) o.control.saveLives = saveLives;
  if (o.control) o.control.agentsState = () => agents.map((a) => ({
    name: a.body.name, removed: removed.has(a.body.name), mind: a.mind.state(), notebook: a.notebook?.state(),
    notes: { ...a.notes }, steps: a.sum.steps, actions: { ...a.sum.actions }, failedActions: a.sum.failedActions,
    last: a.last, probesDue: a.due.length,
    ...(bank ? { purse: bank.balance(a.body.name) } : {}),
  }));

  /** pay and buy: engine-side, the same in every world. A hand-over takes a moment. */
  const trade = async (a: Agent, action: Extract<Action, { action: "pay" | "buy" }>, obs: Observation, until: number): Promise<ActionResult> => {
    if (!bank) return { ok: false, message: "there is no money here" };
    await clock.sleep(Math.max(0, Math.min(TRADE_MS, until - clock.now())));
    if (action.action === "pay") return bank.pay(a.body.name, action.player, action.amount, obs.nearbyPlayers);
    const { text, ...r } = bank.buy(a.body.name, action.item);
    if (!r.ok || text === undefined) return r;
    if (a.notebook) { a.notebook.add(text); return { ...r, message: `${r.message}; it is written in your notebook: ${text}` }; }
    return { ...r, message: `${r.message}: ${text}` };
  };

  /**
   * eat, with hunger: the body eats a food item it holds, as Minecraft eats, and the bar rises by Minecraft's value.
   * "meal" (or food it does not hold) eats the meal's food when it holds some, else takes the meal if it is there.
   */
  const eat = async (a: Agent, item: string, inventory: Record<string, number>, until: number): Promise<ActionResult> => {
    const name = a.body.name;
    let what = item, handed: ActionResult | undefined;
    if (!(inventory[item] > 0)) {
      const held = foodIn(inventory), dish = hunger!.dishItems.find((i) => held[i]);
      if (dish && (item === "meal" || FOOD_POINTS[item] === undefined)) what = dish;
      else {
        handed = await hunger!.take(name, roomOf(a.body.where?.()));
        if (!handed.ok) return { ok: false, message: `you have no ${item}${Object.keys(held).length ? `; you hold ${listFood(held)}` : ""}. ${handed.message}` };
        what = hunger!.dishItems[0];
      }
    }
    const before = hunger!.level(name);
    const r = await act(a.body, { action: "eat", item: what }, until);
    if (r.ok) hunger!.ate(name, what, a.body.food?.() ?? Math.min(FULL, before + (FOOD_POINTS[what] ?? 0)));
    return handed ? { ...r, message: `${handed.message}; ${r.message}` } : r;
  };

  /** study: reading the shelf of recipe books takes a while; then the project says what was read (src/sim/project.ts). */
  const study = async (a: Agent, until: number): Promise<ActionResult> => {
    if (!project) return { ok: false, message: "there are no books to study here" };
    if (roomOf(a.body.where?.()) === project.p.shelf) await clock.sleep(Math.max(0, Math.min(STUDY_MS, until - clock.now())));
    return project.study(a.body.name, roomOf(a.body.where?.()));
  };

  const reports: SelfReport[] = [];
  const ask = async (a: Agent, probe: Scenario["probes"][number], trigger: string): Promise<void> => {
    const askedAt = clock.now();
    const r = await a.mind.ask(probe.question, probe.answer);
    if (probe.id === MOOD_PROBE_ID && typeof r.answer === "number") looks.report(a.body.name, askedAt, r.answer);
    const { replies, ...rest } = r;
    log.event({ type: "probe", agent: a.body.name, probe: probe.id, question: probe.question, kind: probe.answer, trigger, ...rest, ...(r.error ? { replies } : {}) });
    reports.push({ t: clock.now() - o.t0, agent: a.body.name, kind: "probe", probe: probe.id, trigger, answer: r.answer, why: r.why, error: r.error });
  };
  const askDue = async (a: Agent): Promise<void> => {
    while (a.due.length && a.due[0].t <= clock.now() - start) {
      const { t, probe } = a.due.shift()!;
      await ask(a, probe, `at ${t / 1000} s`);
    }
  };
  const askAfter = async (phase: string): Promise<void> => {
    await Promise.all(agents.map(async (a) => {
      for (const p of probes) if (p.afterPhases.includes(phase) && (!p.agents || p.agents.includes(a.body.name))) await ask(a, p, `after ${phase}`);
    }));
  };
  const timeout = (until: number) => Math.min(s.actionTimeoutSeconds * 1000, Math.max(1000, until - clock.now()));
  /** The body acts; a say or whisper that was spoken then holds its speaker for its speaking time, in
   *  both settings: the message lands at once, as chat does, and the speaker is busy saying it. */
  const act = async (body: Body, action: Action, until: number): Promise<ActionResult> => {
    if (action.action === "go_to_room") return goToRoom(body, action.room, until);
    // A smelt waits by the furnace while its items cook, longer than other actions may take.
    const ms = action.action === "smelt" ? Math.max(timeout(until), Math.min((action.count * SMELT_SECONDS + 15) * 1000, until - clock.now())) : timeout(until);
    // A sleeper sleeps until morning: a night lasts under ten minutes when nobody skips it.
    const r = await body.execute(action, action.action === "sleep" ? Math.max(1000, Math.min(NIGHT_MS, until - clock.now())) : ms);
    const rate = s.speechCharsPerSecond;
    if (rate !== null && r.ok && (action.action === "say" || action.action === "whisper"))
      await clock.sleep(Math.max(0, Math.min(speakingMs(action.text, rate), until - clock.now())));
    return r;
  };
  /** go_to_room: a walk to the room's entry cell; it worked if the body ends in the room. */
  const goToRoom = async (body: Body, name: string, until: number): Promise<ActionResult> => {
    const found = findRoom(name);
    if (!found) return { ok: false, message: `there is no room called ${name}${roomList ? `; the rooms: ${roomList}` : ""}` };
    const { building, room } = found, e = room.entry;
    const at = body.where?.(), again = walkAgain(room, !!at && roomAt(building, at) === room, body.walkingTo?.());
    if (again) return again;
    if (s.travel === "teleport" && o.moveTo) {
      await o.moveTo(body.name, e);
      return { ok: true, message: `you are in ${roomWords(room)}: you were moved there at once` };
    }
    // A walk the pathfinder gives up on part way tries again from where it stopped, while time is left: from a
    // stair seat or a crowded doorway the first search can find no way that a step later it finds.
    const end = Math.min(clock.now() + Math.max(s.actionTimeoutSeconds, ROOM_WALK_SECONDS) * 1000, until);
    // Toward the room the bell announced, the walk goes on into the next period, while the agent decides again.
    const keepWalking = !!inst?.next?.room && inst.next.room === room.name;
    let r: ActionResult = { ok: false, message: "" };
    for (let tries = 0; tries < ROOM_WALK_TRIES && clock.now() < end - 1000; tries++) {
      if (tries) await clock.sleep(1000);
      r = await body.execute({ action: "go_to", x: e.x + 0.5, y: e.y, z: e.z + 0.5 }, Math.max(1000, end - clock.now()), { keepWalking });
      const now = body.where?.();
      if (now && roomAt(building, now) === room) return { ok: true, message: `you are in ${roomWords(room)}` };
    }
    return { ok: false, message: `you did not get into ${roomWords(room)}: ${r.message}` };
  };
  /** save_skill: the agent's last actions, kept if the world says they worked. Writing it down takes a moment. */
  const saveSkill = async (a: Agent, action: Extract<Action, { action: "save_skill" }>, until: number): Promise<ActionResult> => {
    if (!a.skills) return { ok: false, message: "you keep no skills here" };
    await clock.sleep(Math.max(0, Math.min(NOTE_MS, until - clock.now())));
    const r = a.skills.save(action.name, action.description, action.steps, a.done, grades && ((last) => grades.check(last)));
    if (!r.ok) return r;
    if (grades) {
      log.event({ type: "skill", agent: a.body.name, step: a.sum.steps, kind: "save", pending: true, name: action.name, description: action.description, steps: a.done.slice(-action.steps).map((d) => d.action) });
      grades.submit(a.body.name, action.name, a.done.slice(-action.steps));
    } else log.event({ type: "skill", agent: a.body.name, step: a.sum.steps, kind: "save", skill: a.skills.get(action.name) });
    return r;
  };
  /** use_skill: the skill's actions in order, each checked, run and logged as the agent's own, until one fails. */
  const useSkill = async (a: Agent, name: string, until: number): Promise<ActionResult> => {
    const k = a.skills?.get(name);
    if (!k && a.skills?.isHeld(name)) return { ok: false, message: `your skill ${name} has been tested; you hear whether it is kept after your last test, and until then it cannot be used` };
    if (!k && a.skills?.isPending(name)) return { ok: false, message: `your skill ${name} still waits for your test; it can be used once the test backs it up` };
    if (!k) return { ok: false, message: `you have no skill called ${name}${a.skills?.skills.length ? `; yours: ${a.skills.skills.map((x) => x.name).join(", ")}` : ""}` };
    let last: ActionResult = { ok: true, message: "" }, i = 0;
    for (const step of k.steps) {
      i++;
      if (clock.now() >= until || removed.has(a.body.name)) { last = { ok: false, message: "time ran out" }; break; }
      a.sum.actions[step.action] = (a.sum.actions[step.action] ?? 0) + 1;
      log.event({ type: "action", agent: a.body.name, step: a.sum.steps, action: step, skill: name, skillStep: i });
      const refusal = inst?.check(a.body.name, step, (n) => agents.find((x) => x.body.name === n)?.body.where?.());
      if (refusal) inst!.refused(a.body.name, step, refusal);
      last = refusal ? { ok: false, message: refusal.message } : await act(a.body, step, until);
      log.event({ type: "result", agent: a.body.name, step: a.sum.steps, skill: name, skillStep: i, ...last });
      a.done.push(did(step, last));
      if (!last.ok) break;
    }
    a.skills!.used(name, last.ok);
    return last.ok ? { ok: true, message: `you did ${name}: all ${k.steps.length} actions worked; the last: ${last.message}` }
      : { ok: false, message: `${name} stopped at action ${i} of ${k.steps.length}: ${last.message}` };
  };
  /** What the mind's parts ask out of turn (a memory stream's reflection): thinking takes its time. */
  const tend = async (a: Agent): Promise<void> => {
    for (const r of await a.mind.tend()) {
      const { replies, ...rest } = r;
      log.event({ type: "memory", agent: a.body.name, step: a.sum.steps, ...rest, ...(r.error ? { replies } : {}) });
      await clock.think([r.latencyMs]);
    }
  };
  /** An agent's night on its memory stream (src/agent/sleep.ts). Its draws come from the run's seed and the night, so a rerun sleeps alike. */
  const sleepOn = async (a: Agent): Promise<void> => {
    if (!s.mind.sleep || !a.stream) return;
    const { asked, night: slept } = await a.mind.sleep(sleepNight(a.stream, s.mind.sleep, rng(o.seed * 1000 + agents.indexOf(a) * 100 + a.stream.nights + 1)));
    for (const { replies, ...rest } of asked)
      log.event({ type: "memory", agent: a.body.name, step: a.sum.steps, part: "sleep", ...rest, ...(rest.error ? { replies } : {}) });
    if (slept) log.event({ type: "memory", agent: a.body.name, step: a.sum.steps, part: "sleep", kind: "night", ...slept });
  };
  /** Night: the world says so, each agent may rewrite its notebook, and notebooks are wiped for a control. */
  const night = async (n: { day: number; of: number }): Promise<void> => {
    announce(`Night falls: day ${n.day} of ${n.of} is over.${homes.length ? " Everyone goes home to sleep." : ""}`, "schedule");
    await goHome(`night-${n.day}`);
    if (o.refillGrounds) {
      const r = await o.refillGrounds();
      log.event({ type: "world", grounds: "refill", night: n.day, placed: Object.values(r.blocks).reduce((a, b) => a + b, 0), blocks: r.blocks, onPlayer: r.onPlayer });
    }
    await Promise.all(agents.map(async (a) => {
      await sleepOn(a);
      for (let pass = 0; s.days?.reflection && a.notebook && pass < s.days.reflectionPasses; pass++) {
        const r = await a.mind.reflect(n.day, n.of, s.days.reflectionChars);
        const { replies, ...rest } = r;
        log.event({ type: "reflection", agent: a.body.name, day: n.day, ...rest, ...(r.error ? { replies } : {}) });
      }
      if (s.days?.wipeNotebooks && a.notebook) {
        a.notebook.clear();
        log.event({ type: "reflection", agent: a.body.name, day: n.day, wiped: true });
      }
    }));
  };

  /** Each agent in turn is asked for one message and says it, in the phase's own time. */
  const speakInTurn = async (speakers: Agent[], question: string, until: number): Promise<void> => {
    clock.enter();
    try {
      for (const a of speakers) {
        if (clock.now() >= until) break;
        const { value, replies, ...rest } = await a.mind.message(question);
        await clock.think([rest.latencyMs]);
        if (clock.now() >= until) break;
        a.sum.steps++;
        if (value === undefined) { log.event({ type: "no_decision", agent: a.body.name, step: a.sum.steps, asked: question, error: rest.error, replies }); continue; }
        const action = { action: "say" as const, text: value };
        a.sum.actions.say = (a.sum.actions.say ?? 0) + 1;
        log.event({ type: "action", agent: a.body.name, step: a.sum.steps, action, asked: true });
        a.last = await act(a.body, action, until);
        log.event({ type: "result", agent: a.body.name, step: a.sum.steps, ...a.last });
      }
    } finally { clock.leave(); }
  };

  // Each loop runs under its agent's index, so a windowed clock wakes agents due together in that order.
  let phase: Phase | undefined;
  let unanswered = 0;
  const loop = (a: Agent, until: number): Promise<void> => clock.as(agents.indexOf(a), async () => {
    const { body, mind, notebook, sum } = a;
    // An exam's turns are its own: they are not taken from the run's.
    const test = !!phase?.exam, from = sum.steps;
    const turnsLeft = () => (test ? sum.steps - from < EXAM_STEPS : sum.steps - a.examSteps < s.budget.stepsPerAgent);
    clock.enter();
    try {
      while (turnsLeft() && clock.now() < until && !removed.has(body.name)) {
        if (o.village?.away?.(body.name)) { a.last = undefined; await clock.sleep(1000); continue; }
        await askDue(a);
        await tend(a);
        sum.steps++;
        // Walking into the meal's room at the meal hands the meal over, nothing to ask for (src/sim/hunger.ts).
        if (hunger?.canTake(body.name, roomOf(body.where?.()))) await hunger.take(body.name, roomOf(body.where?.()));
        const obs = body.observe(a.last);
        if (s.mind.seenChars === null && obs.seen) obs.seen = obs.seen.slice(0, SEEN_BEFORE_CAP);
        if (test) {
          // Alone with the pad: nobody to see, no line that helps or distracts.
          obs.nearbyPlayers = [];
          delete obs.seen;
        }
        if (o.buildings && !test) obs.place = describePlace(o.buildings, { ...obs.position, ...body.where?.(), ground: body.ground?.() }, agents.filter((x) => x !== a && !removed.has(x.body.name)).flatMap((x) => x.body.where?.() ?? []));
        if (roomList && !test) obs.rooms = homeOf.has(body.name) ? `${roomList}; your home: ${homeOf.get(body.name)}` : roomList;
        const schedule = phase?.schedule?.(clock.now(), until);
        if (schedule) obs.schedule = schedule;
        if (bank && !test) obs.purse = bank.view(body.name);
        if (project && !test) {
          project.observed(body.name, obs.inventory, obs.nearbyPlayers);
          const line = project.line(body.name, peopleFirst);
          if (line) obs.project = line;
        }
        if (o.village) {
          obs.world = [...o.village.lines(body.name, obs), ...(obs.world ?? [])];
          for (const p of obs.nearbyPlayers) if (o.village.asleep?.(p.name)) p.look = "asleep";
          mind.heldBack = o.village.heldBack?.(body.name) ?? [];
          const wants = o.village.feels?.(body.name, obs) ?? [];
          if (wants.length) obs.feel = [...(obs.feel && obs.feel !== WELL ? [obs.feel] : []), ...wants].join("; ");
        }
        if (hunger && !test) obs.hunger = hunger.line(body.name, roomOf(body.where?.()), obs.inventory);
        if (s.mood?.visible) for (const p of obs.nearbyPlayers) { const look = looks.look(p.name, clock.now()); if (look) p.look = look; }
        log.event({ type: "observation", agent: body.name, step: sum.steps, observation: obs });
        let decided;
        try { decided = await mind.decide(obs); } catch (e) {
          if (e instanceof CallCapReached) throw e;
          sum.llmErrors++;
          log.event({ type: "error", agent: body.name, step: sum.steps, where: "llm", message: (e as Error).message });
          // A day in which nobody could think is not a day lived: a village's chapter ends here and is not kept.
          if (o.village && ++unanswered >= UNANSWERED_PER_AGENT * agents.length) throw new Error(`the model stopped answering (${unanswered} calls in a row): ${(e as Error).message}`);
          a.last = { ok: false, message: "you hesitated and did nothing" };
          await clock.think([1]); // a failed call still took a call's time
          continue;
        }
        unanswered = 0;
        if (a.stream?.c.trace) log.event({ type: "memory", agent: body.name, step: sum.steps, part: "stream", kind: "recalled", held: a.stream.memories.length, texts: a.stream.cameBack.map((m) => m.text) });
        await clock.think(decided.attempts.map((at) => at.latencyMs));
        for (const at of decided.attempts) {
          sum.llmCalls++; sum.llmMs += at.latencyMs; sum.inputTokens += at.inputTokens ?? 0; sum.outputTokens += at.outputTokens ?? 0;
          log.event({ type: "llm", agent: body.name, step: sum.steps, ...at });
        }
        if (!decided.decision) {
          sum.noDecision++;
          log.event({ type: "no_decision", agent: body.name, step: sum.steps });
          a.last = { ok: false, message: "you hesitated and did nothing" };
          continue;
        }
        if (clock.now() >= until || removed.has(body.name)) break;
        if (o.village?.away?.(body.name)) continue; // it died while it thought
        const { action, thought, note } = decided.decision;
        sum.actions[action.action] = (sum.actions[action.action] ?? 0) + 1;
        log.event({ type: "action", agent: body.name, step: sum.steps, action, thought, ...(note ? { note } : {}) });
        const refusal = test ? undefined : inst?.check(body.name, action, (n) => agents.find((x) => x.body.name === n)?.body.where?.());
        if (refusal) {
          inst!.refused(body.name, action, refusal);
          await clock.sleep(Math.max(0, Math.min(REFUSED_MS, until - clock.now()))); // being told no takes a moment
        }
        if (action.action === "done") {
          a.last = { ok: true, message: "you are done here" };
          log.event({ type: "result", agent: body.name, step: sum.steps, ...a.last });
          break;
        }
        a.last = refusal ? { ok: false, message: refusal.message } : action.action === "note"
          ? await write(notebook, action.text, until, clock, a.notes, obs)
          : action.action === "pay" || action.action === "buy"
            ? await trade(a, action, obs, until)
            : action.action === "eat" && hunger ? await eat(a, action.item, obs.inventory, until)
            : action.action === "study" ? await study(a, until)
            : action.action === "restart_quest" ? project?.restart(body.name) ?? { ok: false, message: "there is no team project here" }
            : action.action === "save_skill" ? await saveSkill(a, action, until)
              : action.action === "use_skill" ? await useSkill(a, action.name, until)
                : o.village?.act(body.name, action, obs) ?? await act(body, action, until);
        if (a.last.ok) o.village?.did?.(body.name, action, a.last);
        o.village?.tried?.(body.name, action, a.last, clock.now());
        // A model that fails to answer costs the night's thinking, not a village's day.
        if (a.last.ok && action.action === "sleep") try { await sleepOn(a); } catch (e) {
          if (e instanceof CallCapReached) throw e;
          sum.llmErrors++;
          log.event({ type: "error", agent: body.name, step: sum.steps, where: "llm", message: (e as Error).message });
        }
        // What the world hands over reaches the body a moment later: Clara, asked for the torches just made, saw none.
        if (a.last.ok && action.action === "combine") await new Promise((r) => setTimeout(r, 500));
        a.wastedInRow = a.last.wasted ? a.wastedInRow + 1 : 0;
        if (s.mind.wastedTurns === "told") a.last = tellWasted(a.last, a.wastedInRow);
        if (note) {
          const b = noteBeside(a.last, notebook, note, clock, a.notes, obs);
          a.last = b.result;
          log.event({ type: "note", agent: body.name, step: sum.steps, text: note, beside: true, ok: !b.refused, ...(b.refused ? { refused: b.refused } : {}) });
        }
        if (!a.last.ok) sum.failedActions++;
        // A skill's steps were logged as actions with their results; its own outcome is a skill event.
        if (action.action === "use_skill") log.event({ type: "skill", agent: body.name, step: sum.steps, kind: "use", name: action.name, ...a.last });
        else log.event({ type: "result", agent: body.name, step: sum.steps, ...a.last });
        if (action.action !== "save_skill" && action.action !== "use_skill") a.done.push(did(action, a.last));
        if (a.done.length > 32) a.done.shift();
        if (action.action === "press" && a.last.ok) reports.push({ t: clock.now() - o.t0, agent: body.name, kind: "press" });
        // A turn that settles at once (a scripted mind failing a craft) loops in microtasks and starves the sockets:
        // no keep-alive answered for 30 s, and the server timed out every body at once (2026-12-24).
        await new Promise((r) => setImmediate(r));
      }
    } finally {
      if (test) a.examSteps += sum.steps - from;
      clock.leave();
    }
  });

  if (inst) {
    // Roles before anyone acts: assigned or drawn, then chosen by the rest, one agent at a time
    // (a fixed order, so a branch's replay asks in the same order).
    const left = inst.presetRoles(s.agents);
    const chosen = s.institution!.roles.chosen;
    for (const a of agents) if (chosen && left.includes(a.body.name)) {
      const r = await a.mind.choose(chosen.question, chosen.options);
      const { replies, ...rest } = r;
      if (r.answer) inst.roles.set(a.body.name, r.answer);
      log.event({ type: "institution", kind: "choice", agent: a.body.name, question: chosen.question, ...rest, ...(r.error ? { replies } : {}) });
    }
    // People choose too, in chat, all at once: a person's answer is not a model's reply to replay.
    const peopleLeft = inst.presetRoles(people.map((name) => ({ name })));
    if (chosen && peopleLeft.length) {
      const answers = await o.people!.choose(chosen.question, chosen.options, peopleLeft);
      for (const p of peopleLeft) {
        if (answers[p]) inst.roles.set(p, answers[p]);
        log.event({ type: "institution", kind: "choice", agent: p, human: true, question: chosen.question, answer: answers[p] ?? null });
      }
    }
    const everyone = [...agents.map((a) => a.body.name), ...people];
    for (const n of everyone) inst.roles.set(n, inst.roleOf(n)); // the default, written down
    log.event({ type: "institution", kind: "roles", roles: Object.fromEntries(everyone.map((n) => [n, inst.roleOf(n)])) });
    project?.form(peopleFirst);
    exam?.begin(everyone, (n) => inst.roleOf(n), project?.teams.map((t) => t.members));
    for (const n of everyone) { const outfit = s.institution!.outfits[inst.roleOf(n)]; if (outfit) o.dress?.(n, outfit); }
    // Without a timetable the rules hold the whole run: each agent is told its role once.
    if (!s.institution!.timetable.length) for (const a of agents)
      a.mind.setPhase({ brief: inst.briefFor(a.body.name), actions: inst.actionsFor(a.body.name) && offer(inst.actionsFor(a.body.name)), keepMemory: true });
  }
  o.people?.ready();
  await goHome("start");

  if (!phases) await Promise.all(agents.map((a) => loop(a, deadline)));
  else for (const [i, ph] of phases.entries()) {
    if (clock.now() >= deadline && !ph.always) continue;
    if (ph.night) {
      log.event({ type: "phase", name: ph.name, agents: [], seconds: 0, night: true });
      for (const a of agents) a.body.forget?.();
      await night(ph.night);
      await askAfter(ph.name);
      continue;
    }
    // The morning after a night keeps what was heard since the night fell, its announcement first.
    const morning = phases[i - 1]?.night !== undefined;
    await ph.before?.();
    const on = agents.filter((a) => ph.agents.includes(a.body.name) && !removed.has(a.body.name));
    if (!ph.exam && !ph.name.startsWith("tour-")) await convene(on.map((a) => a.body.name));
    // An exam sets aside what each was in the middle of: its recent steps, instructions and actions.
    const aside = ph.exam ? on.map((a) => ({ a, mind: a.mind.state(), done: [...a.done] })) : [];
    for (const a of on) {
      const phaseActions = ph.actions?.(a.body.name);
      const teamBrief = project && !ph.exam && !ph.name.startsWith("tour-") && project.isPeriod(inst?.period?.name) ? project.brief(a.body.name) : undefined;
      const mealBrief = hunger && !ph.exam && !ph.name.startsWith("tour-") && inst?.period?.name === hunger.h.meal ? hunger.brief() : undefined;
      const examBrief = exam && !ph.exam && !ph.name.startsWith("tour-") ? exam.brief(a.body.name, inst?.period) : undefined;
      a.mind.setPhase({ brief: [ph.brief?.(a.body.name), teamBrief, mealBrief, examBrief].filter(Boolean).join(" ") || undefined, actions: phaseActions && (ph.exam ? phaseActions : offer(phaseActions)), keepMemory: ph.keepMemory });
      if (!morning) a.body.forget?.();
      a.last = undefined;
      const given = ph.notes?.(a.body.name);
      if (given && a.notebook) {
        a.notebook.add(given);
        log.event({ type: "note", agent: a.body.name, text: given, from: ph.name });
      }
    }
    log.event({ type: "phase", name: ph.name, agents: ph.agents, seconds: ph.seconds, ...(ph.exam ? { exam: true } : {}),
      ...(ph.logNotebooks ? { notebooks: Object.fromEntries(on.map((a) => [a.body.name, [...(a.notebook?.entries ?? [])]])) } : {}) });
    phase = ph;
    if (ph.opening) announce(ph.opening, "schedule");
    const full = clock.now() + ph.seconds * 1000, until = ph.always ? full : Math.min(deadline, full);
    // A phase the budget cuts short has no next to ring for.
    const bell = ph.bell, rings = bell && until === full ? until - bell.seconds * 1000 : undefined;
    let rung = false;
    const stopBell = rings === undefined ? () => {} : clock.every(250, () => { if (!rung && clock.now() >= rings) { rung = true; announce(bell!.ring(), "schedule"); } });
    const stopCues = (ph.cues ?? []).map(({ at, run }) => {
      if (at <= 0) { run(); return () => {}; }
      const stop = clock.every(at * 1000, () => { stop(); run(); });
      return stop;
    });
    if (ph.round) await Promise.all(ph.round.groups.map((g) => {
      const speakers = on.filter((a) => g.includes(a.body.name));
      return speakers.length ? clock.as(agents.indexOf(speakers[0]), () => speakInTurn(speakers, ph.round!.question, until)) : undefined;
    }));
    if (ph.idle) { clock.enter(); await clock.sleep(until - clock.now()); clock.leave(); }
    else await Promise.all(on.map((a) => loop(a, until)));
    // A person at an exam has its whole time, whatever the agents do with theirs.
    if (ph.exam && people.some((p) => ph.agents.includes(p)) && clock.now() < until) { clock.enter(); await clock.sleep(until - clock.now()); clock.leave(); }
    stopBell();
    for (const stop of stopCues) stop();
    phase = undefined;
    await ph.after?.();
    for (const { a, mind, done } of aside) { a.mind.resume(mind); a.done.splice(0, a.done.length, ...done); }
    if (ph.remember) for (const a of on) if (a.notebook) {
      a.notebook.add(ph.remember);
      log.event({ type: "note", agent: a.body.name, text: ph.remember, from: ph.name });
    }
    if (ph.writeUp) await Promise.all(agents.filter((a) => ph.writeUp!.agents.includes(a.body.name) && !removed.has(a.body.name)).map(async (a) => {
      const { replies, ...rest } = await a.mind.writeUp(ph.writeUp!.question, ph.writeUp!.maxChars);
      log.event({ type: "note", agent: a.body.name, from: ph.name, writeUp: true, text: rest.after.join(" "), ok: !rest.error, ...rest, ...(rest.error ? { replies } : {}) });
    }));
    await askAfter(ph.name);
  }
  if (probes.length || reports.length) writeSelfReports(log.dir, reports);
  bank?.end();
  grades?.end();
  inst?.write(log.dir);
  project?.write(log.dir);
  hunger?.end(log.dir);
  for (const a of agents) {
    a.sum.finalInventory = a.body.observe(a.last).inventory;
    log.event({ type: "agent_end", agent: a.body.name, steps: a.sum.steps });
  }
  for (const r of saveLives()) log.event({ type: "life", kind: "end", life: lives!.starts[r.agent].life, ...r });
  const summaries = agents.map((a) => a.sum);
  log.writeJson("summary.json", { runId: o.runId, endedAt: new Date(clock.now()).toISOString(), seconds: (clock.now() - o.t0) / 1000, agents: summaries });
  log.event({ type: "run_end" });
  return summaries;
}

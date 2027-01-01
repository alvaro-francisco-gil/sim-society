/**
 * A village's life, chapter by chapter (`pnpm sim village`, docs/wild.md). A chapter is one run from a sunrise to a later one;
 * when it ends, the world is saved with everyone in it and the next begins from there. A chapter that fails leaves the
 * village as the last one saved it, so it is run again. SIM_HOME/villages/<id>.json holds the village (src/sim/village.ts),
 * SIM_HOME/lives/<id>/ what each person remembers, and the snapshots `<id>-day-<n>` the land, all three at each sunrise.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { simHome } from "../env.js";
import type { LlmBackend } from "../llm/backend.js";
import { dropSnapshot, listSnapshots, snapshot, snapshotLive } from "../world/minecraft/server.js";
import type { LifeFile } from "./lives.js";
import { type MinecraftRunOptions, type MinecraftRunResult, runInMinecraft } from "./minecraft-run.js";
import { Scenario } from "./scenario.js";
import { type DaysLived, daysLived } from "./village-days.js";
import { StuckError } from "./stuck.js";
import type { WantName } from "./wants.js";
import { type Villager, type Village, ageOn, copyVillage, foundVillage, living, nextToWalk, today, villageProblems, walking } from "./village.js";

const villagesDir = (home = simHome()) => join(home, "villages");
const file = (id: string, home?: string) => join(villagesDir(home), `${id}.json`);

export function readVillage(id: string, home?: string): Village | undefined {
  return existsSync(file(id, home)) ? JSON.parse(readFileSync(file(id, home), "utf8")) as Village : undefined;
}
export function saveVillage(v: Village, home?: string): void {
  const wrong = villageProblems(v);
  if (wrong.length) throw new Error(`the village ${v.id} does not hold together: ${wrong.join("; ")}`);
  mkdirSync(villagesDir(home), { recursive: true });
  writeFileSync(`${file(v.id, home)}.tmp`, JSON.stringify(v, null, 2) + "\n");
  renameSync(`${file(v.id, home)}.tmp`, file(v.id, home));
}

/**
 * Each life as the village's saved chapters left it: what a failed chapter, or the village this one was copied from, went on
 * to remember is dropped from its history (its states stay on disk). One who lived through none of them has no life yet.
 */
export function rewindLives(livesDir: string, v: Village): void {
  const dir = join(livesDir, v.id), kept = new Set(v.chapters.map((c) => c.runId));
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name, "life.json");
    if (!existsSync(path)) continue;
    const life = JSON.parse(readFileSync(path, "utf8")) as LifeFile, runs = life.runs.filter((r) => kept.has(r.runId));
    if (runs.length === life.runs.length && life.lives === v.id) continue;
    writeFileSync(path, JSON.stringify({ ...life, life: `${v.id}/${name}`, lives: v.id, runs, head: runs.at(-1)?.end ?? null }, null, 2) + "\n");
  }
}

/** A copy of a village as it stood at the sunrise of a day, with everyone's memories of until then. */
export function makeCopy(from: Village, id: string, day: number, home = simHome()): Village {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`a village's name is lower-case letters, digits and -: ${id}`);
  if (readVillage(id, home)) throw new Error(`there is already a village ${id}`);
  const v = copyVillage(from, id, day), lives = join(home, "lives");
  if (existsSync(join(lives, id))) throw new Error(`there are already lives called ${id}`);
  if (existsSync(join(lives, from.id))) cpSync(join(lives, from.id), join(lives, id), { recursive: true });
  rewindLives(lives, v);
  saveVillage(v, home);
  return v;
}

/**
 * What a person is told of itself: who it is and what it has long known, never what it does. What it knows is not a note in
 * its notebook: ten notes on the bread pushed out what Clara had come with within minutes of arriving (2026-12-29).
 */
const persona = (p: Villager) => ({ name: p.name, description: [p.description, ...(p.notes ?? []).map((n) => `You have long known this, and few people do: ${n}`)].join(" "), ...(p.traits.length ? { temperament: p.traits.join("; ") } : {}) });

/** The scenario of a village's next chapter: whoever lives and walks, for as many days as pass before a child joins them. */
export function chapterScenario(base: Scenario, v: Village, days: number): Scenario {
  const day = today(v), joins = nextToWalk(v, day), n = Math.min(days, joins === undefined ? days : joins - day);
  const people = walking(v, day), names = people.map((p) => p.name), first = !v.chapters.length;
  return Scenario.parse({
    ...base, population: undefined, agents: people.map(persona), lives: { id: v.id },
    wild: { ...base.wild, days: n, villages: first ? base.wild!.villages : [], ...(base.wild!.secrets ? { secrets: { ...base.wild!.secrets, known: Object.fromEntries(Object.entries(base.wild!.secrets.known).filter(([k]) => names.includes(k))) } } : {}) },
    ...(first ? {} : { setup: [], afterPlacement: [] }),
    // A day that nobody sleeps through lasts 20 minutes; a little more, for the last actions to end.
    budget: { ...base.budget, seconds: n * 1200 + 120 },
  });
}

export interface VillageRunOptions {
  /** With people in it, `days` is the most it lasts: it goes on in one chapter, saved at every sunrise, while they play. */
  base: Scenario; id: string; days: number; chapterDays: number; seed: number;
  /** The saved world the village is founded on. */
  world: string;
  backend: LlmBackend; label: string;
  /** Live on when the world holds someone fast, once it is known to be no fault of ours. */
  pastStuck?: boolean;
  say?: (line: string) => void;
}

/** Lives `days` more days of a village, founding it when it does not exist; saves after each chapter. */
export async function liveOn(o: VillageRunOptions): Promise<{ village: Village; runs: MinecraftRunResult[] }> {
  const release = holdVillage(o.id);
  try { return await live(o); } finally { release(); }
}

/** Two research servers may live two villages at once, never one village twice: the file names the process that lives it. */
export function holdVillage(id: string): () => void {
  const path = join(villagesDir(), `${id}.lock`);
  mkdirSync(villagesDir(), { recursive: true });
  for (let tried = false; ; tried = true) {
    try { writeFileSync(path, String(process.pid), { flag: "wx" }); break; } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const pid = readFileSync(path, "utf8").trim();
      if (tried || !pid || existsSync(`/proc/${pid}`)) throw new Error(`the village ${id} is being lived by process ${pid || "?"} already (${path})`);
      rmSync(path, { force: true }); // left by a run that was killed
    }
  }
  return () => rmSync(path, { force: true });
}

async function live(o: VillageRunOptions): Promise<{ village: Village; runs: MinecraftRunResult[] }> {
  const say = o.say ?? console.log, runs: MinecraftRunResult[] = [];
  let v = readVillage(o.id) ?? foundVillage(o.base, o.seed, o.id);
  if (v.scenario !== o.base.id) throw new Error(`the village ${o.id} was founded from ${v.scenario}, not ${o.base.id}`);
  const until = today(v) + o.days - 1, playing = o.base.humans.length > 0;
  while (today(v) <= until && living(v).length) {
    if (!walking(v, today(v)).length) { say("only small children are left: the village ends here"); break; }
    const next = structuredClone(v), day = today(v), scenario = chapterScenario(o.base, v, playing ? until - day + 1 : Math.min(o.chapterDays, until - day + 1));
    const last = day + scenario.wild!.days - 1, savedAs = (d: number) => `${v.id}-day-${d}`;
    // A chapter people play in may end at any sunrise.
    const name = Array.from({ length: playing ? last - day + 1 : 1 }, (_, i) => savedAs(last + 1 - i)).find((n) => listSnapshots().includes(n));
    if (name) throw new Error(`a world ${name} is already saved, though the village has not reached it: look at it, then pnpm mc:drop ${name}`);
    rewindLives(join(simHome(), "lives"), v);
    say(`${v.id}, day ${day} to ${last}${playing ? " at most, while people play" : ""}: ${walking(v, day).map((p) => `${p.name} (${ageOn(p, day)})`).join(", ")}`);
    /** The village as it is at the sunrise after `to`, with the chapter that led there. */
    const reached = (to: number, runId: string): Village => {
      const r = structuredClone(next);
      r.chapters.push({ runId, from: day, to, snapshot: savedAs(to + 1), expecting: structuredClone(next.expecting), people: structuredClone(next.people) });
      return r;
    };
    let kept: string | undefined;
    /** Nothing but the newest sunrise of a chapter still going on is kept: the village is written before the one before it goes. */
    const save: MinecraftRunOptions["save"] = async (d, run) => {
      const now = reached(d - 1, run.runId), before = kept;
      await snapshotLive(savedAs(d), { scenario: scenario.id, center: run.center });
      run.saveLives();
      saveVillage(now);
      kept = savedAs(d);
      if (before) dropSnapshot(before);
    };
    const run = await runInMinecraft({
      scenario, scenarioSha256: createHash("sha256").update(JSON.stringify(scenario)).digest("hex"), backend: o.backend, label: o.label, seed: o.seed, freshWorld: false,
      snapshot: v.chapters.at(-1)?.snapshot ?? o.world, village: next, pastStuck: o.pastStuck, ...(playing ? { save } : {}),
    }).catch(async (e: Error) => {
      if (kept) say(`${v.id} is kept as it was at the last sunrise (${kept})`);
      if (!(e instanceof StuckError)) throw e;
      // The world as it held them, to find the fault in; the village itself stays at its sunrise.
      const held = `${v.id}-stuck`;
      if (listSnapshots().includes(held)) dropSnapshot(held);
      await snapshot(held, { scenario: scenario.id }, true);
      throw new Error(`stopped by itself: ${e.message}. ${v.id} stays at the sunrise of day ${day}; the world as it was is saved as ${held}. If it is no fault of the world, --past-stuck lives on`);
    });
    runs.push(run);
    const lasted = lastDay(run.dir);
    if (lasted === undefined && living(next).some((p) => walking(v, day).some((q) => q.name === p.name))) throw new Error(`the chapter ran out of time before its last sunrise (${run.dir}): the village stays at day ${day}`);
    // Left down: a day lived whole was lost while its server waited for memory to start again, before the village was written (haiku-few-1, 2026-12-30).
    v = reached(lasted ?? last, run.runId);
    await snapshot(v.chapters.at(-1)!.snapshot, { scenario: scenario.id, center: run.center }, true);
    saveVillage(v);
    if (kept) dropSnapshot(kept);
    if (run.closed) { say(`the game is over: ${v.id} is saved at the sunrise of day ${today(v)}`); break; }
  }
  if (!living(v).length) say(`nobody is left in ${v.id}`);
  return { village: v, runs };
}

/** What each chapter of a village brought, from the logs of its runs; those whose log is gone are left out. */
export function villageDays(v: Village, home = simHome()): DaysLived[] {
  const chapters = v.chapters.flatMap((c) => {
    const log = join(home, "runs", c.runId, "events.jsonl");
    return existsSync(log) ? [{ from: c.from, to: c.to, events: readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as unknown) }] : [];
  });
  return daysLived(chapters, v.people.map((p) => p.name));
}

/** The last day a run saw through to its end, or undefined when its time or its people ran out first. */
function lastDay(dir: string): number | undefined {
  const over = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { type: string; wild?: string; day?: number }).find((e) => e.type === "world" && e.wild === "over");
  return over?.day;
}

/** Someone from elsewhere joins a copy of a village at its next sunrise: an intervention, never made in a village lived whole. */
export function arrive(v: Village, p: { name: string; age: number; description: string; temperament?: string; wants?: WantName[]; notes?: string[] }): void {
  if (!v.copyOf) throw new Error(`${v.id} is lived without interference: copy it first (--copy <new name> --from <day>)`);
  if (v.people.some((q) => q.name.toLowerCase() === p.name.toLowerCase())) throw new Error(`${v.id} already has or had a ${p.name}`);
  const day = today(v);
  v.people.push({ name: p.name, born: day - p.age, description: p.description, traits: p.temperament?.split("; ") ?? [], ...(p.wants ? { wants: p.wants } : {}), ...(p.notes ? { notes: p.notes } : {}), arrived: day });
  v.interventions.push({ day, what: `${p.name} (${p.age}) arrives: ${p.description}` });
}

/** A village in plain lines: who lives, who died, who was born, and what was done to it. */
export function villageLines(v: Village): string[] {
  const day = today(v), alive = living(v);
  return [
    `${v.id}: day ${day} at sunrise, ${alive.length} alive, ${v.people.length - alive.length} dead, ${v.people.filter((p) => p.parents).length} born here${v.copyOf ? `; a copy of ${v.copyOf.id} from day ${v.copyOf.day}` : ""}`,
    ...alive.map((p) => `  ${p.name}, ${ageOn(p, day)}${p.parents ? `, child of ${p.parents.join(" and ")}` : ""}`),
    ...v.people.filter((p) => p.died).map((p) => `  † day ${p.died!.day}: ${p.died!.cause}`),
    ...v.interventions.map((i) => `  day ${i.day}, from outside: ${i.what}`),
  ];
}

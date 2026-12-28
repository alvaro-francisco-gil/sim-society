/** Looks up everything a story claims in the saved grid and the runs' logs, and refuses the story when something is not there. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { FilmScene, Pads, Scene, Shown, Story } from "./story.js";

type Event = { t: number; type: string; agent?: string; [k: string]: unknown };
export interface Evidence { facts: Record<string, { jq: string; value: number }>; runs: string[] }
export interface Checked { scenes: FilmScene[]; title: string; evidence: Evidence }

export class StoryError extends Error {
  constructor(public problems: string[]) { super(problems.join("\n")); }
}

const NUMBER_WORD = /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|dozens?|half|third|quarter|twice|per ?cent|zero)\b/i;
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** `{name}` as digits, `{name:word}` spelled out up to ten. A number typed by hand is a problem. */
export function fill(text: string, facts: Record<string, number>, problems: string[]): string {
  const bare = text.replace(/\{[^}]*\}/g, "");
  const typed = bare.match(/\d+/)?.[0] ?? bare.match(NUMBER_WORD)?.[0];
  if (typed) problems.push(`"${typed}" is typed by hand in "${text}": make it a fact`);
  return text.replace(/\{([^}:]*)(?::(\w+))?\}/g, (whole, name: string, as?: string) => {
    const v = facts[name];
    if (v === undefined) { problems.push(`no fact named "${name}" in "${text}"`); return whole; }
    if (as && as !== "word") problems.push(`unknown format "${as}" in "${text}"`);
    return as === "word" ? (WORDS[v] ?? String(v)) : v.toLocaleString("en-US");
  });
}

const jq = (args: string[]) => JSON.parse(execFileSync("jq", ["-c", ...args], { encoding: "utf8", maxBuffer: 1 << 28 })) as unknown;

/** "openai:Qwen/Qwen3-8B-AWQ" as "Qwen3-8B", "claude-cli:haiku" as "Claude Haiku". */
export function modelName(backend: string): string {
  const [kind, ...rest] = backend.split(":"), name = rest.join(":").split("/").at(-1)!.replace(/-AWQ$/, "");
  return kind === "claude-cli" ? `Claude ${name.charAt(0).toUpperCase()}${name.slice(1)}` : name || kind;
}

export function check(story: Story, home: string): Checked {
  const problems: string[] = [];
  const inside = (...parts: string[]) => {
    const p = resolve(home, ...parts);
    if (!p.startsWith(resolve(home) + sep)) throw new StoryError([`${parts.join("/")} is outside ${home}`]);
    return p;
  };
  const gridFile = inside("probes", story.grid);
  if (!existsSync(gridFile)) throw new StoryError([`no saved grid ${gridFile}`]);
  const grid = JSON.parse(readFileSync(gridFile, "utf8")) as { results: { runs: { dir: string; error?: string }[] }[] };
  const missing = grid.results.flatMap((r) => r.runs.filter((x) => x.error)).length;
  if (missing) problems.push(`the grid is not finished: ${missing} runs are pending or failed`);
  const inGrid = new Set(grid.results.flatMap((r) => r.runs.map((x) => x.dir.split("/").at(-1)!)));
  const cell = (i: number) => { const c = grid.results[i]; if (!c) throw new StoryError([`the grid has no cell ${i}`]); return c; };

  const facts: Record<string, number> = {}, evidence: Evidence = { facts: {}, runs: [] };
  for (const [name, f] of Object.entries(story.facts)) {
    try {
      const v = f.cells
        ? jq(["-n", f.jq, ...f.cells.flatMap((i) => cell(i).runs.map((r) => join(r.dir, "events.jsonl")))])
        : jq([f.jq, gridFile]);
      if (typeof v !== "number" || !Number.isFinite(v)) { problems.push(`fact ${name} is ${JSON.stringify(v)}, not a number`); continue; }
      facts[name] = v; evidence.facts[name] = { jq: f.jq, value: v };
    } catch (e) { problems.push(`fact ${name}: ${(e as Error).message.split("\n").slice(0, 2).join(" ")}`); }
  }

  const logs = new Map<string, Event[]>();
  const log = (run: string): Event[] => {
    let e = logs.get(run);
    if (!e) {
      const p = inside("runs", run, "events.jsonl");
      if (!existsSync(p)) throw new StoryError([`no run ${run}`]);
      e = readFileSync(p, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Event);
      logs.set(run, e); evidence.runs.push(run);
    }
    return e;
  };
  const only = (run: string, what: string, test: (e: Event) => boolean): Event | undefined => {
    const hits = log(run).filter(test);
    if (hits.length !== 1) problems.push(`${what}: ${hits.length} in ${run}, expected one`);
    return hits.length === 1 ? hits[0] : undefined;
  };
  const put = (s: string) => fill(s, facts, problems);

  const scene = (c: Scene): FilmScene => {
    const say = c.say.map(put);
    if (c.kind === "claim") return { kind: c.kind, say, lines: c.lines.map(put) };
    if (c.kind === "points") return { kind: c.kind, say, title: put(c.title), points: c.points.map(put) };
    if (c.kind === "wall") {
      const tests = c.classes.map((k, i) => `if (${k.test}) then ${i}`).join(" el") + " else null end";
      const groups = c.groups.map((g) => {
        g.cells.forEach(cell);
        const learners = jq([`[.results[${g.cells.join(",")}].runs[].course.tests[]?.learners[] | ${tests}]`, gridFile]) as (number | null)[];
        if (!learners.length || learners.includes(null)) problems.push(`wall group "${g.label}": learners in no class, or none at all`);
        return { label: put(g.label), learners: learners.map((x) => x ?? 0) };
      });
      return { kind: c.kind, say, title: put(c.title), groups, classes: c.classes.map((k, i) => ({ label: k.label, tone: k.tone, n: groups.flatMap((g) => g.learners).filter((x) => x === i).length })) };
    }
    if (c.standsFor !== "anecdote" && !inGrid.has(c.run)) problems.push(`${c.run} is not a run of the grid: call it an anecdote`);
    const common = { say, standsFor: c.standsFor, why: put(c.why), source: `run ${c.run}`, model: modelName((JSON.parse(readFileSync(inside("runs", c.run, "manifest.json"), "utf8")) as { backend: string }).backend) };
    if (c.kind === "footage") {
      const film = inside("film", "takes", `${c.take}.mp4`), about = film.replace(/mp4$/, "json");
      if (!existsSync(film) || !existsSync(about)) { problems.push(`no film ${c.take}: pnpm film ${c.run} --out ${film}`); return { ...common, kind: c.kind, clip: film, start: 0, seconds: 0 }; }
      const made = JSON.parse(readFileSync(about, "utf8")) as { run: string; seconds: number };
      if (made.run !== c.run) problems.push(`${c.take} is a film of ${made.run}, not of ${c.run}`);
      if (c.to > made.seconds + 0.5) problems.push(`${c.take} lasts ${made.seconds.toFixed(1)} s, and the scene goes to ${c.to}`);
      if (!evidence.runs.includes(c.run)) evidence.runs.push(c.run);
      return { ...common, kind: c.kind, clip: film, start: c.from, seconds: c.to - c.from };
    }
    if (c.kind === "note") {
      const notes = c.notes.map((t, i) => {
        const e = only(c.run, `${c.agent}'s note at ${t}`, (x) => x.agent === c.agent && x.t === t && (x.type === "note" || (x.type === "action" && (x.action as { action: string }).action === "note")));
        return { label: put(c.labels[i]), text: String(e?.type === "action" ? (e.action as { text: string }).text : (e?.text ?? "")) };
      });
      return { ...common, agent: c.agent, kind: c.kind, notes, ...(notes.length === 2 ? { same: notes[0].text === notes[1].text } : {}) };
    }
    const pads = (e: Event | undefined, label: string): Pads => ({ label, right: (e?.pattern as string[]) ?? [], laid: (e?.pad as string[]) ?? [] });
    const show = c.show.map((s): Shown => {
      if ("thought" in s) return { thought: String(only(c.run, `${c.agent}'s thought at ${s.thought}`, (x) => x.agent === c.agent && x.type === "action" && x.t === s.thought && typeof x.thought === "string")?.thought ?? "") };
      if ("test" in s) return { pads: [pads(only(c.run, `${c.agent}'s test ${s.test}`, (x) => x.course === "test" && x.step === s.test && x.agent === c.agent), "The test")] };
      return { pads: s.tries.map((n) => pads(only(c.run, `${c.agent}'s try ${n}`, (x) => x.course === "practice" && x.agent === c.agent && x.attempt === n), `Try ${n}`)) };
    });
    return { ...common, agent: c.agent, kind: c.kind, title: put(c.title), show };
  };
  const scenes = story.scenes.map(scene), title = put(story.title);
  put(story.question);
  if (problems.length) throw new StoryError([...new Set(problems)]);
  return { scenes, title, evidence };
}

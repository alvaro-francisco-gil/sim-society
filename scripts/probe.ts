/**
 * `pnpm probe <grid.json>`: a grid of test runs in one command, and one table. A test, never an
 * experiment: it writes no record and draws no finding (AGENTS.md). Each cell of the grid is one
 * combination of scenario overrides, setting and model; each cell runs once per seed through
 * `sim run`. The table gives, per cell: runs, students, mean post-test, exact pads and the shifted
 * post-test (judge 4; teach-skill),
 * mean answer per probe, with exams (src/sim/exam.ts) the students tested and the last exam's means beside
 * the first's, and the run folders; the whole result is saved to SIM_HOME/probes/<time>.json.
 *
 * `pnpm probe grid.json [--parallel N]`: text-twin runs go N at a time against the same model
 * server (a text run keeps about one model call in flight, so N runs keep about N in flight).
 * Minecraft runs share one server: one at a time under the server lock, beside the text runs. Each
 * run is one Node process of about 150 MB, so the default is 6, fewer when less RAM is free
 * (`defaultParallel`). Lines, table and saved file come out in grid order, whatever order runs
 * finish in, so a parallel probe prints what a sequential one (`--parallel 1`) would.
 *
 * The saved file is written from the start and again after each run, its unfinished runs marked `pending`. After a
 * stop, `pnpm probe grid.json --resume` takes the newest file of the same grid, code and models, keeps its good
 * runs and does the pending and failed ones; with none to go on from it starts afresh, and with nothing left it
 * prints the table again. So a queue of probes can always say `--resume`.
 *
 * grid.json:
 *   {
 *     "scenario": "scenarios/teach-skill-v2.json",
 *     "settings": ["text", "minecraft"],               default ["text"]
 *     "seeds": [0, 1],                                  default [0]
 *     "models": [                                       default [{ "label": "default", "backend": "openai" }]
 *       { "label": "qwen", "backend": "openai" },
 *       { "label": "llama", "backend": "openai",
 *         "env": { "LLM_MODEL": "AMead10/Llama-3.2-3B-Instruct-AWQ", "LLM_BASE_URL": "http://127.0.0.1:8001/v1" } }
 *     ],
 *     "seedPaths": ["teach.seed"],                      settings that take each run's seed too: another rule per seed
 *     "record": [0],                                    seeds whose Minecraft runs are taped, to film later (docs/videos.md)
 *     "set": ["teach.condition=told", "teach.teacher=null"],   overrides every run gets
 *     "grid": { "teach.level": [1, 3], "teach.countedPad": [false, true] }   one cell per combination
 *     "variants": { "told": ["teach.condition=told", "teach.teacher=null"],     named bundles of overrides,
 *                   "taught": ["teach.condition=dialogue"],                 crossed with the grid; a bundle may
 *                   "shown": { "teach.condition": "demonstration" } }       also be an object, path to value
 *   }
 *
 * Runs with a course (docs/course.md) print their own tables instead (scripts/course-table.ts): one column per
 * test, with a 95 % interval over runs. The saved file keeps each run's seed and every learner's scores, so two
 * cells can be compared seed by seed. Tests of the battery print theirs (scripts/battery-table.ts), and `pnpm battery` makes their grids.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { freemem } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { CourseAnalysis } from "../src/analysis/course.js";
import type { ExamAnalysis } from "../src/analysis/exam.js";
import { type CampusScore, campusScore } from "../src/sim/arrivals.js";
import { teachMeans } from "../src/sim/teach.js";
import { wholeNumber } from "../src/sim/args.js";
import { env, loadEnv, simHome } from "../src/env.js";
import { here } from "../src/world/minecraft/which.js";
import { courseTables } from "./course-table.js";
import { batteryTable } from "./battery-table.js";
import type { BatteryAnalysis } from "../src/analysis/battery.js";

export interface ProbeModel { label: string; backend: string; env?: Record<string, string>; args?: string[] }
export interface ProbeGrid {
  scenario: string; settings?: string[]; seeds?: number[]; seedPaths?: string[]; record?: number[]; models?: ProbeModel[];
  set?: string[]; grid?: Record<string, unknown[]>; variants?: Record<string, string[] | Record<string, unknown>>;
}
export interface Cell { key: string; setting: string; model: ProbeModel; set: string[] }
export interface RunNumbers {
  dir: string; students: number; post?: number; exactPost?: number; shiftedPost?: number; pre?: number;
  probes: Record<string, number>;
  /** A run with exams (src/analysis/exam.ts): the means over the students who do not hold the rule, in the last exam. */
  exam?: { students: number; before?: number; score: number; exact: number; shifted: number; gain?: number; spread: number };
  /** A campus run (src/sim/arrivals.ts): wasted turns, and the quests, arrivals and meals they must not cost. */
  campus?: CampusScore & { inputPerCall: number };
  /** Steps whose model call was refused or failed: an agent that went silent part way. */
  modelErrors?: number;
  error?: string;
  /** Not run yet, or stopped before it ended: what --resume runs. */
  pending?: true;
  /** The run's --seed: runs of two cells with the same seed are a pair. */
  seed?: number;
  /** A course's analysis: every learner's scores on every test. */
  course?: CourseAnalysis;
  /** A test of the battery (docs/battery.md). */
  battery?: BatteryAnalysis;
}

/** Every combination of the grid's values, settings and models: one cell each, in a stable order. */
export function cells(g: ProbeGrid): Cell[] {
  let combos: [string, unknown][][] = [[]];
  for (const [path, values] of Object.entries(g.grid ?? {}))
    combos = combos.flatMap((c) => values.map((v) => [...c, [path, v] as [string, unknown]]));
  const out: Cell[] = [];
  const variants: [string | undefined, string[]][] = g.variants ? Object.entries(g.variants).map(([n, v]) => [n, Array.isArray(v) ? v : Object.entries(v).map(([path, x]) => `${path}=${JSON.stringify(x)}`)]) : [[undefined, []]];
  for (const setting of g.settings ?? ["text"])
    for (const model of g.models ?? [{ label: "default", backend: "openai" }])
      for (const [vName, vSet] of variants)
        for (const c of combos)
          out.push({
            key: [setting, model.label, ...(vName ? [vName] : []), ...c.map(([p, v]) => `${p.split(".").at(-1)}=${JSON.stringify(v)}`)].join(" "),
            setting, model, set: [...(g.set ?? []), ...vSet, ...c.map(([p, v]) => `${p}=${JSON.stringify(v)}`)],
          });
  return out;
}

/** The settings of one run: its cell's, those that follow the seed, and whether it is one of the taped. */
export const settingsOf = (g: ProbeGrid, cell: Cell, seed: number): string[] =>
  [...cell.set, ...(g.seedPaths ?? []).map((path) => `${path}=${seed}`), ...(cell.setting === "minecraft" && g.record?.includes(seed) ? ["record=true"] : [])];

/** Above this share of steps without a model reply, an agent of a battery run was silent rather than unwilling: no result. */
const SILENT = 0.05;

/** The numbers a probe reads from a finished run's own files. */
export function runNumbers(dir: string): RunNumbers {
  const judge = JSON.parse(readFileSync(join(dir, "judge.json"), "utf8"));
  // A run whose agents never got a model reply still ends and is graded (empty pads, all zeros):
  // that is the model server gone, not a result (2026-12-09: a probe reported 0.00 everywhere).
  const sumPath = join(dir, "summary.json");
  let modelErrors = 0, inputPerCall = NaN, silent = false;
  if (existsSync(sumPath)) {
    const sum = JSON.parse(readFileSync(sumPath, "utf8")) as { agents?: { llmCalls?: number; steps?: number; llmErrors?: number; inputTokens?: number }[] };
    const steps = (sum.agents ?? []).reduce((a, x) => a + (x.steps ?? 0), 0);
    const calls = (sum.agents ?? []).reduce((a, x) => a + (x.llmCalls ?? 0), 0);
    inputPerCall = (sum.agents ?? []).reduce((a, x) => a + (x.inputTokens ?? 0), 0) / calls;
    if (steps > 0 && calls === 0) return { dir, students: 0, probes: {}, error: "no model call succeeded: is the model server up?" };
    modelErrors = (sum.agents ?? []).reduce((a, x) => a + (x.llmErrors ?? 0), 0);
    silent = (sum.agents ?? []).some((x) => (x.llmErrors ?? 0) > SILENT * (x.steps ?? 0));
  }
  const t = judge.teaching && teachMeans(judge.teaching), exam = examNumbers(dir), campus = campusScore(dir);
  const probes: Record<string, number[]> = {};
  const csv = join(dir, "probes.csv");
  if (existsSync(csv)) {
    const [head, ...rows] = readFileSync(csv, "utf8").trim().split("\n");
    const cols = head.split(",");
    for (const r of rows) {
      const v = Object.fromEntries(parseCsvLine(r).map((x, i) => [cols[i], x]));
      if (v.kind !== "probe" || v.answer === "") continue;
      const n = v.answer === "yes" ? 1 : v.answer === "no" ? 0 : Number(v.answer);
      if (Number.isFinite(n)) (probes[v.probe] ??= []).push(n);
    }
  }
  const analysis = join(dir, "analysis.json");
  const { course, battery } = existsSync(analysis) ? (JSON.parse(readFileSync(analysis, "utf8")) as { course?: CourseAnalysis; battery?: BatteryAnalysis }) : {};
  if (battery && silent) return { dir, students: 0, probes: {}, error: `${modelErrors} steps without a model reply: an agent was silent for part of the test (a prompt too long, or the server gone)` };
  return {
    ...(course ? { course } : {}), ...(battery ? { battery } : {}), ...(exam ? { exam } : {}), ...(campus ? { campus: { ...campus, inputPerCall } } : {}),
    dir, students: t?.n ?? 0, ...(modelErrors ? { modelErrors } : {}), post: t?.post, exactPost: t?.exactPost, shiftedPost: t?.shiftedPost, pre: t?.pre,
    probes: Object.fromEntries(Object.entries(probes).map(([k, xs]) => [k, xs.reduce((a, b) => a + b, 0) / xs.length])),
  };
}

function examNumbers(dir: string): RunNumbers["exam"] {
  const path = join(dir, "analysis.json");
  const x = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as { exam?: ExamAnalysis }).exam : undefined;
  const last = x && x.means[x.exams.at(-1) ?? ""];
  if (!last) return undefined;
  const { n, score, exact, shifted, spread } = last;
  return { students: n, ...(x.exams.length > 1 && x.means.before ? { before: x.means.before.score } : {}), score, exact, shifted, ...(x.gain !== undefined ? { gain: x.gain } : {}), spread };
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : "-");

/** A cell's exam numbers, weighted by the students tested. */
function examCells<K extends "before" | "score" | "exact" | "shifted" | "gain" | "spread">(runs: RunNumbers[], cols: readonly K[]): string[] {
  if (!cols.length) return [];
  const xs = runs.flatMap((r) => r.exam ?? []), n = xs.reduce((s, x) => s + x.students, 0);
  return [String(n), ...cols.map((k) => f2(n && xs.every((x) => x[k] !== undefined) ? xs.reduce((s, x) => s + x[k]! * x.students, 0) / n : NaN))];
}

/** One line per cell: runs, students, post-test and exact pads weighted by students, probe means. */
export function table(results: { cell: Cell; runs: RunNumbers[] }[]): string {
  const probeIds = [...new Set(results.flatMap((r) => r.runs.flatMap((x) => Object.keys(x.probes))))].sort();
  // The exams' columns, only when a run has exams.
  const EXAM = ["before", "score", "exact", "shifted", "gain", "spread"] as const;
  const examCols = results.some((r) => r.runs.some((x) => x.exam)) ? EXAM : [];
  const head = ["cell", "runs", "students", "post", "exact", "shifted", ...(examCols.length ? ["tested"] : []), ...examCols.map((k) => `exam-${k}`), ...probeIds];
  const rows = results.map(({ cell, runs }) => {
    const ok = runs.filter((r) => !r.error);
    const n = ok.reduce((s, r) => s + r.students, 0);
    const w = (k: "post" | "exactPost" | "shiftedPost") => (n ? ok.reduce((s, r) => s + (r[k] ?? 0) * r.students, 0) / n : NaN);
    return [cell.key, `${ok.length}/${runs.length}`, String(n), f2(w("post")), f2(w("exactPost")), f2(ok.every((r) => r.shiftedPost !== undefined) ? w("shiftedPost") : NaN),
      ...examCells(ok, examCols),
      ...probeIds.map((p) => f2(avg(ok.map((r) => r.probes[p]).filter((x): x is number => x !== undefined))))];
  });
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  return [head, ...rows].map((r) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ")).join("\n");
}

/** Campus runs: a line per run and each cell's means, so a spread between seeds is seen beside a gap between cells. */
export function campusTable(results: { cell: Cell; runs: RunNumbers[] }[]): string {
  const line = (key: string, c: NonNullable<RunNumbers["campus"]>[]) => {
    const m = (f: (x: (typeof c)[number]) => number) => avg(c.map(f));
    return [key, `${(100 * m((x) => x.wasted / x.turns)).toFixed(1)}%`, `${m((x) => x.quests).toFixed(1)}/${c[0].questsOf}`, `${m((x) => x.class).toFixed(1)}/${c[0].classOf}`,
      `${m((x) => x.meals).toFixed(1)}/${c[0].mealsOf}`, m((x) => x.turns).toFixed(0), m((x) => x.undecided).toFixed(0), m((x) => x.inputPerCall).toFixed(0)];
  };
  const rows = results.flatMap(({ cell, runs }) => {
    const ok = runs.filter((r) => r.campus && !r.error);
    return ok.length ? [line(cell.key, ok.map((r) => r.campus!)), ...ok.map((r) => line(`  seed ${r.seed}`, [r.campus!]))] : [];
  });
  const all = [["cell", "wasted", "quests", "class", "meals", "turns", "undecided", "tokens a call"], ...rows], widths = all[0].map((_, i) => Math.max(...all.map((r) => r[i].length)));
  return all.map((r) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ")).join("\n");
}

const RUN_MB = 250;

/** Runs at once by default: 6, or as many as fit in the free RAM after 1 GB for everything else. */
export function defaultParallel(freeBytes = freemem()): number {
  return Math.max(1, Math.min(6, Math.floor((freeBytes / 2 ** 20 - 1024) / RUN_MB)));
}

/** Runs `tasks` at most `n` at a time, starting them in order; the results keep the tasks' order. */
export async function pool<T>(n: number, tasks: (() => Promise<T>)[]): Promise<T[]> {
  const out: T[] = new Array(tasks.length);
  let next = 0;
  const lane = async () => { while (next < tasks.length) { const i = next++; out[i] = await tasks[i](); } };
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, lane));
  return out;
}

/** Hands `emit` the values in index order, holding back any that arrive before an earlier one. */
export function inOrder<T>(emit: (i: number, v: T) => void): (i: number, v: T) => void {
  const held = new Map<number, T>();
  let next = 0;
  return (i, v) => {
    held.set(i, v);
    while (held.has(next)) { emit(next, held.get(next)!); held.delete(next++); }
  };
}

/** A probe's saved file: whole once no run is pending. */
export interface SavedProbe { grid: ProbeGrid; parallel?: number; made?: string; pid?: number; results: { cell: Cell; runs: RunNumbers[] }[] }

/** What a run's numbers depend on beside the grid: the code and scenarios as they stand, and the default models. */
function madeWith(): string {
  const root = resolve(import.meta.dirname, ".."), paths = ["src", "scenarios", "package.json", "pnpm-lock.yaml"];
  const git = (...args: string[]) => execFileSync("git", [...args, "--", ...paths], { cwd: root, encoding: "utf8", maxBuffer: 2 ** 28 });
  const untracked = git("ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean).map((f) => f + readFileSync(join(root, f), "utf8"));
  const models = ["LLM_MODEL", "LLM_BASE_URL", "CLAUDE_MODEL"].map((k) => env(k, "-"));
  return createHash("sha256").update(JSON.stringify([git("ls-files", "-s"), git("diff", "HEAD"), untracked, models])).digest("hex").slice(0, 16);
}

/** The newest saved probe of the same grid made with the same code and models, to go on from. */
export function resumable(dir: string, grid: ProbeGrid, made: string): { path: string; saved: SavedProbe } | undefined {
  if (!existsSync(dir)) return undefined;
  for (const f of readdirSync(dir).filter((x) => /^\d{4}-.*\.json$/.test(x)).sort().reverse()) {
    let saved: SavedProbe;
    try { saved = JSON.parse(readFileSync(join(dir, f), "utf8")) as SavedProbe; } catch { continue; }
    if (saved.made === made && JSON.stringify(saved.grid) === JSON.stringify(grid)) return { path: join(dir, f), saved };
  }
  return undefined;
}

/** Writes a file whole or not at all: a stop in the middle leaves the one before. */
function writeWhole(path: string, value: unknown): void {
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2) + "\n");
  renameSync(`${path}.tmp`, path);
}

function exec(cmd: string, args: string[], env?: Record<string, string>): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((done) => {
    const p = spawn(cmd, args, { cwd: resolve(import.meta.dirname, ".."), env: { ...process.env, ...env } });
    let stdout = "", stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("error", (e) => done({ status: null, stdout, stderr: stderr + e.message }));
    p.on("close", (status) => done({ status, stdout, stderr }));
  });
}

/** The line that says what went wrong: a thrown validation error ends in "]", its message is above. */
export function errorLine(out: string): string {
  const m = [...out.matchAll(/"message":\s*"([^"]*)"/g)].at(-1)?.[1];
  return m ?? out.trim().split("\n").at(-1) ?? "";
}

/** Whether an OpenAI-compatible server answers its model list. */
export async function reachable(baseUrl: string): Promise<boolean> {
  try { return (await fetch(`${baseUrl.replace(/\/$/, "")}/models`, { signal: AbortSignal.timeout(5000) })).ok; } catch { return false; }
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { parallel: { type: "string" }, resume: { type: "boolean", default: false } } });
  const path = positionals[0];
  if (!path) { console.log("usage: pnpm probe <grid.json> [--parallel N] [--resume]   (the format is at the top of scripts/probe.ts)"); process.exit(2); }
  const parallel = values.parallel === undefined ? defaultParallel() : wholeNumber("--parallel", values.parallel, 1);
  const g = JSON.parse(readFileSync(path, "utf8")) as ProbeGrid;
  const strays = (g.record ?? []).filter((s) => !(g.seeds ?? [0]).includes(s));
  if (strays.length) throw new Error(`record names seeds the grid does not run: ${strays.join(", ")}`);
  if (g.record?.length && !(g.settings ?? ["text"]).includes("minecraft")) throw new Error("record needs Minecraft runs: a text run has no bodies");
  loadEnv();
  const home = simHome(), lock = here().lock;
  mkdirSync(home, { recursive: true });
  const all = cells(g), seeds = g.seeds ?? [0];
  const jobs = all.flatMap((cell) => seeds.map((seed) => ({ cell, seed })));
  for (const m of new Set(all.map((c) => c.model))) {
    if (m.backend !== "openai") continue;
    const url = m.env?.LLM_BASE_URL ?? env("LLM_BASE_URL");
    if (!(await reachable(url))) { console.error(`model ${m.label}: nothing answers at ${url}/models; start the server first`); process.exit(1); }
  }
  const outDir = join(home, "probes"), made = madeWith();
  mkdirSync(outDir, { recursive: true });
  const before = values.resume ? resumable(outDir, g, made) : undefined;
  const out = before?.path ?? join(outDir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  const pid = before?.saved.pid;
  if (pid && existsSync(`/proc/${pid}`)) throw new Error(`${out} is still being run by process ${pid}`);
  const byJob: RunNumbers[] = before?.saved.results.flatMap((r) => r.runs) ?? jobs.map(({ seed }) => ({ seed, dir: "", students: 0, probes: {}, error: "not run yet", pending: true }));
  const results = () => all.map((cell, c) => ({ cell, runs: byJob.slice(c * seeds.length, (c + 1) * seeds.length) }));
  const save = (running = true) => writeWhole(out, { grid: g, parallel, made, ...(running ? { pid: process.pid } : {}), results: results() } satisfies SavedProbe);
  const todo = new Set(jobs.flatMap((_, i) => (byJob[i].error ? [i] : [])));
  save();
  console.log(`${all.length} cells × ${seeds.length} seeds = ${jobs.length} runs${before ? `, ${jobs.length - todo.size} of them done before (${out})` : ""}; text runs ${parallel} at a time`);
  const numbers = (r: RunNumbers) => (r.battery ? `score ${f2(r.battery.score)}, chance ${f2(r.battery.chance)}` : r.course ? r.course.tests.map((t) => `${t.test} ${f2(t.mean?.score ?? t.teacher?.score ?? NaN)}`).join(", ") : `post ${f2(r.post ?? NaN)}, exact ${f2(r.exactPost ?? NaN)}`);
  const print = inOrder<RunNumbers>((i, r) => console.log(`  ${jobs[i].cell.key} seed ${jobs[i].seed}: ${r.error
    ? `failed: ${r.error}` : `${numbers(r)}${r.exam ? `, exam ${f2(r.exam.before ?? NaN)} to ${f2(r.exam.score)}` : ""}${r.modelErrors ? `, ${r.modelErrors} steps without a model reply` : ""} (${r.dir})`}`));
  const task = (i: number) => async (): Promise<void> => {
    if (!todo.has(i)) return print(i, byJob[i]);
    if (madeWith() !== made) throw new Error("the code or a scenario changed since this probe began: its runs would not compare (what is done is saved)");
    const { cell, seed } = jobs[i];
    // One Node process per run (no pnpm or tsx wrapper processes): RAM is what limits --parallel.
    const sim = ["--import", "tsx", "src/sim/cli.ts", "run", resolve(g.scenario), "--setting", cell.setting, "--backend", cell.model.backend,
      "--seed", String(seed), ...settingsOf(g, cell, seed).flatMap((s) => ["--set", s]), ...(cell.model.args ?? [])];
    // Minecraft runs share one server: one at a time, under the lock every agent uses.
    const p = cell.setting === "minecraft"
      ? await exec("flock", [lock, process.execPath, ...sim], cell.model.env)
      : await exec(process.execPath, sim, cell.model.env);
    const dir = /^log: (.+)$/m.exec(p.stdout)?.[1];
    const r: RunNumbers = { seed, ...(p.status !== 0 || !dir
      ? { dir: dir ?? "", students: 0, probes: {}, error: errorLine(p.stderr || p.stdout) }
      : runNumbers(dir)) };
    byJob[i] = r;
    save();
    print(i, r);
  };
  const minecraft = jobs.flatMap((j, i) => (j.cell.setting === "minecraft" ? [i] : []));
  const text = jobs.flatMap((j, i) => (j.cell.setting === "minecraft" ? [] : [i]));
  await Promise.all([pool(1, minecraft.map(task)), pool(parallel, text.map(task))]);
  save(false);
  const courses = results().map(({ cell, runs }) => ({ key: cell.key, total: runs.length, runs: runs.flatMap((r) => (r.course && !r.error ? [{ seed: r.seed, course: r.course }] : [])) }));
  const battery = results().map(({ cell, runs }) => ({ key: cell.key, model: `${cell.setting} ${cell.model.label}`, total: runs.length, beside: cell.set.filter((x) => !x.startsWith("battery")), runs: runs.flatMap((r) => (r.battery && !r.error ? [r.battery] : [])) }));
  console.log("\n" + (battery.some((c) => c.runs.length) ? batteryTable(battery) : courses.some((c) => c.runs.length) ? courseTables(courses) : table(results())));
  if (byJob.some((r) => r.campus)) console.log("\n" + campusTable(results()));
  console.log(`\nsaved: ${out}`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename))
  main().catch((e) => { console.error((e as Error).message); process.exit(1); });

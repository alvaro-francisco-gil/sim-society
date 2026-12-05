/**
 * `pnpm probe <grid.json>`: a grid of test runs in one command, and one table. A test, never an
 * experiment: it writes no record and draws no finding (AGENTS.md). Each cell of the grid is one
 * combination of scenario overrides, setting and model; each cell runs once per seed through
 * `pnpm sim run`, Minecraft runs one at a time under the shared server lock. The table gives, per
 * cell: runs, students, mean post-test and exact pads (teach-skill), mean answer per probe, and the
 * run folders; the whole result is saved to SIM_HOME/probes/<time>.json.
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
 *     "set": ["teach.condition=told", "teach.teacher=null"],   overrides every run gets
 *     "grid": { "teach.level": [1, 3], "teach.countedPad": [false, true] }   one cell per combination
 *   }
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export interface ProbeModel { label: string; backend: string; env?: Record<string, string>; args?: string[] }
export interface ProbeGrid {
  scenario: string; settings?: string[]; seeds?: number[]; models?: ProbeModel[];
  set?: string[]; grid?: Record<string, unknown[]>;
}
export interface Cell { key: string; setting: string; model: ProbeModel; set: string[] }
export interface RunNumbers {
  dir: string; students: number; post?: number; exactPost?: number; pre?: number;
  probes: Record<string, number>;
  error?: string;
}

/** Every combination of the grid's values, settings and models: one cell each, in a stable order. */
export function cells(g: ProbeGrid): Cell[] {
  let combos: [string, unknown][][] = [[]];
  for (const [path, values] of Object.entries(g.grid ?? {}))
    combos = combos.flatMap((c) => values.map((v) => [...c, [path, v] as [string, unknown]]));
  const out: Cell[] = [];
  for (const setting of g.settings ?? ["text"])
    for (const model of g.models ?? [{ label: "default", backend: "openai" }])
      for (const c of combos)
        out.push({
          key: [setting, model.label, ...c.map(([p, v]) => `${p.split(".").at(-1)}=${JSON.stringify(v)}`)].join(" "),
          setting, model, set: [...(g.set ?? []), ...c.map(([p, v]) => `${p}=${JSON.stringify(v)}`)],
        });
  return out;
}

/** The numbers a probe reads from a finished run's own files. */
export function runNumbers(dir: string): RunNumbers {
  const judge = JSON.parse(readFileSync(join(dir, "judge.json"), "utf8"));
  const t = judge.teaching?.mean;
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
  return {
    dir, students: t?.n ?? 0, post: t?.post, exactPost: t?.exactPost, pre: t?.pre,
    probes: Object.fromEntries(Object.entries(probes).map(([k, xs]) => [k, xs.reduce((a, b) => a + b, 0) / xs.length])),
  };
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

/** One line per cell: runs, students, post-test and exact pads weighted by students, probe means. */
export function table(results: { cell: Cell; runs: RunNumbers[] }[]): string {
  const probeIds = [...new Set(results.flatMap((r) => r.runs.flatMap((x) => Object.keys(x.probes))))].sort();
  const head = ["cell", "runs", "students", "post", "exact", ...probeIds];
  const rows = results.map(({ cell, runs }) => {
    const ok = runs.filter((r) => !r.error);
    const n = ok.reduce((s, r) => s + r.students, 0);
    const w = (k: "post" | "exactPost") => (n ? ok.reduce((s, r) => s + (r[k] ?? 0) * r.students, 0) / n : NaN);
    return [cell.key, `${ok.length}/${runs.length}`, String(n), f2(w("post")), f2(w("exactPost")),
      ...probeIds.map((p) => f2(avg(ok.map((r) => r.probes[p]).filter((x): x is number => x !== undefined))))];
  });
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  return [head, ...rows].map((r) => r.map((c, i) => (i === 0 ? c.padEnd(widths[i]) : c.padStart(widths[i]))).join("  ")).join("\n");
}

function main(): void {
  const path = process.argv[2];
  if (!path) { console.log("usage: pnpm probe <grid.json>   (the format is at the top of scripts/probe.ts)"); process.exit(2); }
  const g = JSON.parse(readFileSync(path, "utf8")) as ProbeGrid;
  const home = (process.env.SIM_HOME ?? "~/.cache/sim-society").replace(/^~(?=\/|$)/, homedir());
  const lock = join(home, "server.lock");
  mkdirSync(home, { recursive: true });
  const results: { cell: Cell; runs: RunNumbers[] }[] = [];
  const all = cells(g), seeds = g.seeds ?? [0];
  console.log(`${all.length} cells × ${seeds.length} seeds = ${all.length * seeds.length} runs`);
  for (const cell of all) {
    const runs: RunNumbers[] = [];
    for (const seed of seeds) {
      const sim = ["-s", "sim", "run", resolve(g.scenario), "--setting", cell.setting, "--backend", cell.model.backend, "--seed", String(seed),
        ...cell.set.flatMap((s) => ["--set", s]), ...(cell.model.args ?? [])];
      // Minecraft runs share one server: one at a time, under the lock every agent uses.
      const [cmd, args] = cell.setting === "minecraft" ? ["flock", [lock, "pnpm", ...sim]] : ["pnpm", sim];
      const r = spawnSync(cmd, args, { cwd: resolve(import.meta.dirname, ".."), encoding: "utf8", env: { ...process.env, ...cell.model.env }, maxBuffer: 64 * 1024 * 1024 });
      const dir = /^log: (.+)$/m.exec(r.stdout ?? "")?.[1];
      if (r.status !== 0 || !dir) runs.push({ dir: dir ?? "", students: 0, probes: {}, error: (r.stderr || r.stdout || "").trim().split("\n").at(-1) });
      else runs.push(runNumbers(dir));
      const last = runs.at(-1)!;
      console.log(`  ${cell.key} seed ${seed}: ${last.error ? `failed: ${last.error}` : `post ${f2(last.post ?? NaN)}, exact ${f2(last.exactPost ?? NaN)} (${last.dir})`}`);
    }
    results.push({ cell, runs });
  }
  console.log("\n" + table(results));
  const outDir = join(home, "probes");
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(out, JSON.stringify({ grid: g, results }, null, 2) + "\n");
  console.log(`\nsaved: ${out}`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) main();

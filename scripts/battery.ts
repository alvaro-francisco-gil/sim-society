/**
 * `pnpm battery`: the catalogue of tests, from one person alone to a society (docs/battery.md).
 * `pnpm battery run <test|step|all>...`: those tests, each beside its floor and its ceiling, as a grid for `pnpm probe`.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { TESTS, pickTests } from "../src/battery/battery.js";
import { ARMS, type Arm, STEPS } from "../src/battery/game.js";
import { loadEnv, simHome } from "../src/env.js";
import { wholeNumber } from "../src/sim/args.js";
import type { ProbeGrid } from "./probe.js";

const USAGE = `usage: pnpm battery                                 the tests, by step
       pnpm battery run <test|step|all>... [--seeds 4] [--arms main,floor,ceiling] [--backend openai|claude|scripted]
                    [--set battery.people=6]... [--agent-model Ana=<model>@<url>]... [--parallel N] [--resume]`;

/** One cell per test and arm. --set changes every cell, so it suits a run of one test. */
export function batteryGrid(o: { words: string[]; arms: Arm[]; seeds: number; set: string[]; backend: string; args: string[] }): ProbeGrid {
  return {
    scenario: "scenarios/battery.json", seeds: Array.from({ length: o.seeds }, (_, i) => i),
    models: [{ label: o.backend, backend: o.backend, ...(o.args.length ? { args: o.args } : {}) }],
    variants: Object.fromEntries(pickTests(o.words).flatMap((t) => o.arms.map((arm) => [`${t.id}/${arm}`, [`battery=${JSON.stringify({ test: t.id, arm })}`, ...o.set]]))),
  };
}

export function catalogue(): string {
  return STEPS.map((step) => `${step.toUpperCase()}\n${TESTS.filter((t) => t.step === step).map((t) => `  ${t.id}\n    ${t.what}\n    Score: ${t.score}.\n    Floor: ${t.arms.floor}. Ceiling: ${t.arms.ceiling}.\n    Settings: ${Object.entries(t.defaults).map(([k, v]) => `${k} ${v}`).join(", ")}.`).join("\n")}`).join("\n\n");
}

function main(): void {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    seeds: { type: "string", default: "4" }, arms: { type: "string", default: ARMS.join(",") }, backend: { type: "string", default: "openai" }, set: { type: "string", multiple: true, default: [] },
    "agent-model": { type: "string", multiple: true, default: [] }, parallel: { type: "string" }, resume: { type: "boolean", default: false }, help: { type: "boolean" },
  } });
  if (!positionals.length && !values.help) return console.log(catalogue());
  if (values.help || positionals[0] !== "run" || !positionals[1]) { console.log(USAGE); process.exit(values.help ? 0 : 2); }
  const arms = values.arms!.split(",") as Arm[];
  for (const a of arms) if (!ARMS.includes(a)) throw new Error(`the arms are ${ARMS.join(", ")}, not ${a}`);
  loadEnv();
  const grid = batteryGrid({ words: positionals.slice(1), arms, seeds: wholeNumber("--seeds", values.seeds!, 1), set: values.set!, backend: values.backend!, args: values["agent-model"]!.flatMap((m) => ["--agent-model", m]) });
  const text = JSON.stringify(grid, null, 2) + "\n", dir = join(simHome(), "battery");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${createHash("sha256").update(text).digest("hex").slice(0, 12)}.json`);
  writeFileSync(path, text);
  const r = spawnSync(process.execPath, ["--import", "tsx", "scripts/probe.ts", path, ...(values.parallel ? ["--parallel", values.parallel] : []), ...(values.resume ? ["--resume"] : [])], { cwd: resolve(import.meta.dirname, ".."), stdio: "inherit" });
  process.exit(r.status ?? 1);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename))
  try { main(); } catch (e) { console.error((e as Error).message); process.exit(1); }

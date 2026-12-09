/**
 * Runs the branches of one text-twin run (src/sim/branch.ts, docs/branches.md): the change, and by
 * default an unchanged control beside it, each `repeat` times. Model sampling makes two continuations
 * differ even with no change, so one branch against its parent says little: pair k of the change and
 * of the control share their sampling seeds (salt k), and the difference that matters is between
 * the two sets.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LlmBackend } from "../llm/backend.js";
import { Change, NO_CHANGE, changeLabel, checkSet, isNoChange, readReplies } from "./branch.js";
import { Scenario, recordedScenario } from "./scenario.js";
import { TextRunResult, runInText } from "./text-run.js";

export interface BranchOptions {
  parentDir: string;
  atSeconds: number;
  change: Change;
  /** Branches per arm. One branch keeps the parent's seeds (salt 0); more use salts 1..N. */
  repeat?: number;
  /** Run unchanged controls beside the change (default true; a run with no change is all controls). */
  control?: boolean;
  backend: LlmBackend;
  agentBackends?: Record<string, LlmBackend>;
  runsDir?: string;
}

export interface BranchResult extends TextRunResult { arm: "change" | "control"; salt: number }

interface ParentManifest {
  runId: string; scenario: unknown; scenarioSha256: string; seed: number; backend: string;
  agentBackends?: Record<string, string>; world?: { kind?: string }; budget?: unknown;
}

export async function runBranches(o: BranchOptions): Promise<BranchResult[]> {
  const m = JSON.parse(readFileSync(join(o.parentDir, "manifest.json"), "utf8")) as ParentManifest;
  if (m.world?.kind !== "text") throw new Error(`${m.runId} is not a text-twin run: Minecraft runs cannot be branched yet (docs/branches.md)`);
  const scenario = recordedScenario(m.scenario);
  const atMs = Math.round(o.atSeconds * 1000);
  if (atMs <= 0 || atMs >= scenario.budget.seconds * 1000) throw new Error(`--at must fall inside the run (0 to ${scenario.budget.seconds} s)`);
  const names = scenario.agents.map((a) => a.name);
  for (const n of o.change.remove) if (!names.includes(n)) throw new Error(`${n} is not one of the run's agents`);
  for (const s of o.change.set) checkSet(s);
  if (o.backend.id !== m.backend) console.warn(`warning: the parent thought with ${m.backend}, this branch goes on with ${o.backend.id}`);
  const replies = readReplies(o.parentDir);
  const repeat = o.repeat ?? 1;
  const salts = repeat === 1 ? [0] : Array.from({ length: repeat }, (_, k) => k + 1);
  const arms: { arm: "change" | "control"; change: Change }[] = isNoChange(o.change)
    ? [{ arm: "control", change: NO_CHANGE }]
    : [{ arm: "change", change: o.change }, ...(o.control === false ? [] : [{ arm: "control" as const, change: NO_CHANGE }])];
  const out: BranchResult[] = [];
  for (const salt of salts)
    for (const a of arms) {
      const r = await runInText({
        // A fresh copy each time: a --set change edits the scenario it runs.
        scenario: parentScenario(m), scenarioSha256: m.scenarioSha256, backend: o.backend, agentBackends: o.agentBackends,
        label: `branch-${changeLabel(a.change)}-at${o.atSeconds}-k${salt}`, seed: m.seed, runsDir: o.runsDir,
        branch: { parent: m.runId, atMs, change: a.change, salt, replies },
      });
      out.push({ ...r, arm: a.arm, salt });
    }
  return out;
}

/** The parent's scenario; with lives, each starts from the state it had when the parent started, and is not saved. */
function parentScenario(m: ParentManifest): Scenario {
  const s = recordedScenario(m.scenario);
  return s.lives ? { ...s, lives: { ...s.lives, start: m.runId } } : s;
}

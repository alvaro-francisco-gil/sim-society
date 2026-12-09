/**
 * A generation's training set: what its agents saw and replied, for the steps a rule selects
 * (docs/generations.md). The prompts are not in the log, only their hashes (replies.jsonl), so each
 * text run is replayed with its recorded replies, as a branch replays its parent: every prompt is
 * rebuilt and kept only if its hash is the recorded one.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { ChatMessage, Completion, CompletionRequest, LlmBackend } from "../llm/backend.js";
import { RecordedReply, promptHash, readReplies } from "../sim/branch.js";
import type { RunEvent } from "../sim/log.js";
import { recordedScenario } from "../sim/scenario.js";
import { runInText } from "../sim/text-run.js";
import type { TextTiming } from "../world/text/timing.js";

export const GenerationConfig = z.object({
  /** The generation's name: its folder under SIM_HOME/generations and the adapter's name on the server. */
  name: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/),
  /** The runs the generation lived: run ids under SIM_HOME/runs, or paths. */
  runs: z.array(z.string()).min(1),
  /** decided: every step that ended in a valid action; succeeded: only those whose action succeeded. */
  steps: z.enum(["decided", "succeeded"]).default("succeeded"),
  /** Whose steps: everyone, named agents, or the top N of each run by an outcome. The outcome is a
   *  path into judge.json or analysis.json with {agent} for the agent's name, e.g.
   *  "judge:teaching.students.{agent}.post.score"; agents without a number are left out. */
  agents: z.union([
    z.literal("all"),
    z.object({ names: z.array(z.string()).min(1) }).strict(),
    z.object({ top: z.number().int().positive(), by: z.string().regex(/^(judge|analysis):.*\{agent\}/) }).strict(),
  ]).default("all"),
  train: z.object({
    /** The unquantised weights of the model vLLM serves (Qwen/Qwen3-4B-AWQ is a quantisation of Qwen/Qwen3-4B). */
    base: z.string().default("Qwen/Qwen3-4B"),
    rank: z.number().int().positive().default(16),
    alpha: z.number().positive().default(32),
    steps: z.number().int().positive().default(200),
    lr: z.number().positive().default(2e-4),
    gradAccum: z.number().int().positive().default(4),
    /** Longer examples are left out, not cut: a cut prompt is not one the agent saw. */
    maxLen: z.number().int().positive().default(4096),
    seed: z.number().int().default(0),
  }).strict().prefault({}),
}).strict();
export type GenerationConfig = z.infer<typeof GenerationConfig>;

/** One training pair: the prompt as the model received it, and the reply it gave. */
export interface Example { messages: { role: "system" | ChatMessage["role"]; content: string }[]; completion: string; source: { run: string; agent: string; step: number } }

export interface RunStats { run: string; agents: string[]; calls: number; replayed: number; mismatched: number; selected: number }
export interface DatasetInfo {
  name: string; createdAt: string; rule: Omit<GenerationConfig, "train">;
  runs: RunStats[]; examples: number; sha256: string;
}

/** A recorded call rebuilt by the replay: the prompt the agent saw, and whether its hash matched. */
interface ReplayedCall { agent: string; n: number; req: CompletionRequest; rec: RecordedReply; matched: boolean }

/** Feeds an agent's recorded replies back in call order, and keeps every prompt it was asked. */
class ReplayBackend implements LlmBackend {
  readonly id = "replay";
  private n = 0;
  constructor(private agent: string, private recorded: RecordedReply[], private out: ReplayedCall[]) {}
  async complete(req: CompletionRequest): Promise<Completion> {
    const n = this.n++, rec = this.recorded[n];
    // Past the recorded calls the replay has left its run; waiting out the clock ends it.
    if (!rec) return { text: '{"action":"wait","seconds":60}', latencyMs: 0 };
    this.out.push({ agent: this.agent, n, req, rec, matched: promptHash(req) === rec.hash });
    return { text: rec.text, latencyMs: rec.latencyMs, inputTokens: rec.inputTokens, outputTokens: rec.outputTokens };
  }
}

interface Manifest {
  runId: string; scenario: unknown; scenarioSha256: string; seed: number; backend: string;
  agentBackends?: Record<string, string>; world?: { kind?: string; timing?: TextTiming };
}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, "utf8")) as T;
const readEvents = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunEvent);

/** Replays a text run with its recorded replies, in a scratch folder that is removed afterwards. */
export async function replayRun(runDir: string, scratch: string): Promise<{ manifest: Manifest; calls: ReplayedCall[] }> {
  const m = readJson<Manifest>(join(runDir, "manifest.json"));
  if (m.world?.kind !== "text") throw new Error(`${m.runId} is not a text-twin run: only text runs can be replayed for their prompts (docs/generations.md)`);
  const backends = [m.backend, ...Object.values(m.agentBackends ?? {})];
  if (backends.some((b) => b.startsWith("claude-cli:"))) throw new Error(`${m.runId} thought with the Claude subscription (${backends.join(", ")}): never training data`);
  const replies = readReplies(runDir);
  const calls: ReplayedCall[] = [];
  const scenario = recordedScenario(m.scenario);
  const agentBackends = Object.fromEntries(scenario.agents.map((a) => [a.name, new ReplayBackend(a.name, replies[a.name] ?? [], calls)]));
  const unknown: LlmBackend = { id: "replay", complete: async () => { throw new Error("an agent the run did not have"); } };
  const runsDir = mkdtempSync(join(scratch, "replay-"));
  try {
    await runInText({ scenario, scenarioSha256: m.scenarioSha256, backend: unknown, agentBackends, label: "replay", seed: m.seed, timing: m.world.timing, runsDir });
  } finally { rmSync(runsDir, { recursive: true, force: true }); }
  return { manifest: m, calls };
}

/** Reads a number at "judge:a.b.{agent}.c" or "analysis:..." from a run's folder. */
export function outcome(runDir: string, by: string, agent: string): number | undefined {
  const [file, path] = [by.slice(0, by.indexOf(":")), by.slice(by.indexOf(":") + 1)];
  const f = join(runDir, `${file}.json`);
  if (!existsSync(f)) return undefined;
  let v: unknown = readJson<unknown>(f);
  for (const key of path.replaceAll("{agent}", agent).split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[key] : undefined;
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

/** The agents whose steps a rule takes from one run. People (human: true) never. */
export function chooseAgents(rule: GenerationConfig["agents"], runDir: string, agents: string[], events: RunEvent[]): string[] {
  const humans = new Set(events.filter((e) => e.human === true && e.agent).map((e) => e.agent!));
  const pool = agents.filter((a) => !humans.has(a));
  if (rule === "all") return pool;
  if ("names" in rule) return pool.filter((a) => rule.names.includes(a));
  return pool.map((a) => ({ a, v: outcome(runDir, rule.by, a) }))
    .filter((x): x is { a: string; v: number } => x.v !== undefined)
    .sort((x, y) => y.v - x.v || x.a.localeCompare(y.a))
    .slice(0, rule.top).map((x) => x.a);
}

/**
 * The selected steps of one replayed run, as training pairs. A step's calls are found among the
 * agent's calls by their replies, in order (the llm events); other calls (a survey question, a
 * night's notebook) are not steps. The pair is the attempt that gave the valid action.
 */
export function selectExamples(runId: string, calls: ReplayedCall[], events: RunEvent[], agents: string[], steps: GenerationConfig["steps"]): Example[] {
  const out: Example[] = [];
  for (const agent of agents) {
    const llm = events.filter((e) => e.type === "llm" && e.agent === agent && !e.human);
    const acted = new Set(events.filter((e) => e.type === "action" && e.agent === agent && !e.human).map((e) => e.step as number));
    const ok = new Set(events.filter((e) => e.type === "result" && e.agent === agent && !e.human && e.ok === true).map((e) => e.step as number));
    let p = 0;
    for (const c of calls.filter((x) => x.agent === agent)) {
      const e = llm[p];
      if (!e || e.reply !== c.rec.text) continue;
      p++;
      const step = e.step as number;
      if (e.error || !c.matched || !acted.has(step) || (steps === "succeeded" && !ok.has(step))) continue;
      out.push({
        messages: [{ role: "system", content: c.req.system }, ...c.req.messages.map((m) => ({ role: m.role, content: m.content }))],
        completion: c.rec.text, source: { run: runId, agent, step },
      });
    }
  }
  return out;
}

/** Builds the data set into dir: dataset.jsonl (one Example per line) and dataset.json (what made it). */
export async function buildDataset(cfg: GenerationConfig, runDirOf: (id: string) => string, dir: string): Promise<DatasetInfo> {
  mkdirSync(dir, { recursive: true });
  const examples: Example[] = [];
  const runs: RunStats[] = [];
  for (const id of cfg.runs) {
    const runDir = runDirOf(id);
    const { manifest, calls } = await replayRun(runDir, dir);
    const events = readEvents(runDir);
    const agents = chooseAgents(cfg.agents, runDir, recordedScenario(manifest.scenario).agents.map((a) => a.name), events);
    const picked = selectExamples(manifest.runId, calls, events, agents, cfg.steps);
    const recorded = Object.values(readReplies(runDir)).reduce((n, r) => n + r.length, 0);
    runs.push({ run: manifest.runId, agents, calls: recorded, replayed: calls.length, mismatched: calls.filter((c) => !c.matched).length, selected: picked.length });
    examples.push(...picked);
  }
  const lines = examples.map((e) => JSON.stringify(e) + "\n").join("");
  writeFileSync(join(dir, "dataset.jsonl"), lines);
  const { train: _train, ...rule } = cfg;
  const info: DatasetInfo = { name: cfg.name, createdAt: new Date().toISOString(), rule, runs, examples: examples.length, sha256: createHash("sha256").update(lines).digest("hex") };
  writeFileSync(join(dir, "dataset.json"), JSON.stringify(info, null, 2) + "\n");
  return info;
}

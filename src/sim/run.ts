import { execFileSync } from "node:child_process";
import { Action } from "../agent/actions.js";
import { LlmMind } from "../agent/mind.js";
import { Notebook } from "../agent/notebook.js";
import { Observation } from "../agent/observation.js";
import { LlmBackend } from "../llm/backend.js";
import { RunLog } from "./log.js";
import { Scenario } from "./scenario.js";

export interface ActionResult { ok: boolean; message: string }

/** What the runner needs from a world, per agent. Minecraft is one implementation. */
export interface Body {
  readonly name: string;
  observe(last?: ActionResult): Observation;
  execute(a: Action, timeoutMs: number): Promise<ActionResult>;
  quit(): void;
}

export interface RunOptions {
  scenario: Scenario;
  scenarioSha256: string;
  backend: LlmBackend;
  bodies: Body[];
  log: RunLog;
  runId: string;
  seed: number;
  t0: number;
  world: Record<string, unknown>;   // world facts for the manifest (version, seed...)
}

export interface AgentSummary {
  name: string; steps: number; actions: Record<string, number>; failedActions: number;
  noDecision: number; llmCalls: number; llmMs: number; inputTokens: number; outputTokens: number;
  finalInventory: Record<string, number>;
}

function git(...args: string[]): string {
  try { return execFileSync("git", args, { encoding: "utf8", cwd: import.meta.dirname, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return "unknown"; }
}

/** Runs every agent's loop (observe, decide, act) in parallel until the budget is spent. */
export async function runScenario(o: RunOptions): Promise<AgentSummary[]> {
  const { scenario: s, log } = o;
  const deadline = o.t0 + s.budget.seconds * 1000;
  const manifest = {
    runId: o.runId, scenarioId: s.id, scenarioSha256: o.scenarioSha256, scenario: s,
    backend: o.backend.id, seed: o.seed,
    code: { commit: git("rev-parse", "HEAD"), dirty: git("status", "--porcelain") !== "" },
    world: o.world, node: process.version, startedAt: new Date(o.t0).toISOString(),
  };
  log.writeJson("manifest.json", manifest);
  log.event({ type: "run_start", runId: o.runId });

  const loop = async (body: Body, idx: number): Promise<AgentSummary> => {
    const persona = s.agents.find((a) => a.name === body.name)!;
    // A notebook when the agent can write in one.
    const notebook = !s.actions || s.actions.includes("note") ? new Notebook() : undefined;
    const mind = new LlmMind(o.backend, {
      persona, world: s.world, memorySteps: s.mind.memorySteps, temperature: s.mind.temperature, seed: o.seed * 1000 + idx * 100, actions: s.actions, notebook,
    });
    const sum: AgentSummary = { name: body.name, steps: 0, actions: {}, failedActions: 0, noDecision: 0, llmCalls: 0, llmMs: 0, inputTokens: 0, outputTokens: 0, finalInventory: {} };
    let last: ActionResult | undefined;
    while (sum.steps < s.budget.stepsPerAgent && Date.now() < deadline) {
      sum.steps++;
      const obs = body.observe(last);
      log.event({ type: "observation", agent: body.name, step: sum.steps, observation: obs });
      let decided;
      try { decided = await mind.decide(obs); } catch (e) {
        log.event({ type: "error", agent: body.name, step: sum.steps, where: "llm", message: (e as Error).message });
        last = { ok: false, message: "you hesitated and did nothing" };
        continue;
      }
      for (const a of decided.attempts) {
        sum.llmCalls++; sum.llmMs += a.latencyMs; sum.inputTokens += a.inputTokens ?? 0; sum.outputTokens += a.outputTokens ?? 0;
        log.event({ type: "llm", agent: body.name, step: sum.steps, ...a });
      }
      if (!decided.decision) {
        sum.noDecision++;
        log.event({ type: "no_decision", agent: body.name, step: sum.steps });
        last = { ok: false, message: "you hesitated and did nothing" };
        continue;
      }
      if (Date.now() >= deadline) break;
      const { action, thought } = decided.decision;
      sum.actions[action.action] = (sum.actions[action.action] ?? 0) + 1;
      log.event({ type: "action", agent: body.name, step: sum.steps, action, thought });
      last = action.action === "note"
        ? (notebook ? { ok: true, message: `you wrote in your notebook (${notebook.add(action.text)} notes)` } : { ok: false, message: "you have no notebook" })
        : await body.execute(action, Math.min(s.actionTimeoutSeconds * 1000, Math.max(1000, deadline - Date.now())));
      if (!last.ok) sum.failedActions++;
      log.event({ type: "result", agent: body.name, step: sum.steps, ...last });
    }
    sum.finalInventory = body.observe(last).inventory;
    log.event({ type: "agent_end", agent: body.name, steps: sum.steps });
    return sum;
  };

  const summaries = await Promise.all(o.bodies.map(loop));
  log.writeJson("summary.json", { runId: o.runId, endedAt: new Date().toISOString(), seconds: (Date.now() - o.t0) / 1000, agents: summaries });
  log.event({ type: "run_end" });
  return summaries;
}

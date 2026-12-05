import { execFileSync } from "node:child_process";
import { Action, ActionName } from "../agent/actions.js";
import { LlmMind } from "../agent/mind.js";
import { Notebook } from "../agent/notebook.js";
import { Observation } from "../agent/observation.js";
import { LlmBackend } from "../llm/backend.js";
import { Clock, realClock } from "./clock.js";
import { RunLog } from "./log.js";
import { Scenario } from "./scenario.js";

export interface ActionResult { ok: boolean; message: string }

/** What the runner needs from a world, per agent. Minecraft is one implementation. */
export interface Body {
  readonly name: string;
  observe(last?: ActionResult): Observation;
  execute(a: Action, timeoutMs: number): Promise<ActionResult>;
  quit(): void;
  /** Drops what was heard and seen but not yet observed, at the start of a phase. */
  forget?(): void;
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
  t0: number;
  world: Record<string, unknown>;   // world facts for the manifest (version, seed...)
  /** The run's phases, in order; one phase of every agent when absent. */
  phases?: Phase[];
  /** The run's clock: the wall clock (Minecraft) unless given (the text twin's virtual clock). */
  clock?: Clock;
}

export interface AgentSummary {
  name: string; steps: number; actions: Record<string, number>; failedActions: number;
  noDecision: number; llmCalls: number; llmMs: number; inputTokens: number; outputTokens: number;
  finalInventory: Record<string, number>;
}

function git(...args: string[]): string {
  try { return execFileSync("git", args, { encoding: "utf8", cwd: import.meta.dirname, stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return "unknown"; }
}

/** Writing takes a moment, as it does for a person: a note that cost nothing was written in a
 *  loop (Qwen3-4B students wrote one about every second, the same line again and again). */
export const NOTE_MS = 2000;

async function write(notebook: Notebook | undefined, text: string, until: number, clock: Clock): Promise<ActionResult> {
  if (!notebook) return { ok: false, message: "you have no notebook" };
  await clock.sleep(Math.max(0, Math.min(NOTE_MS, until - clock.now())));
  if (notebook.entries.at(-1) === text.trim()) return { ok: false, message: "that is already the last line in your notebook" };
  return { ok: true, message: `you wrote in your notebook (${notebook.add(text)} notes)` };
}

/** Runs every agent's loop (observe, decide, act) in parallel until the budget is spent. */
export async function runScenario(o: RunOptions): Promise<AgentSummary[]> {
  const { scenario: s, log } = o;
  const clock = o.clock ?? realClock;
  const deadline = o.t0 + s.budget.seconds * 1000;
  const manifest = {
    runId: o.runId, scenarioId: s.id, scenarioSha256: o.scenarioSha256, scenario: s,
    backend: o.backend.id, seed: o.seed,
    ...(o.agentBackends ? { agentBackends: Object.fromEntries(Object.entries(o.agentBackends).map(([n, b]) => [n, b.id])) } : {}),
    code: { commit: git("rev-parse", "HEAD"), dirty: git("status", "--porcelain") !== "" },
    world: o.world, node: process.version, startedAt: new Date(o.t0).toISOString(),
    clock: o.clock && o.clock !== realClock ? "virtual" : "wall",
  };
  log.writeJson("manifest.json", manifest);
  log.event({ type: "run_start", runId: o.runId });

  // Every agent's mind, notebook and tally live for the whole run, across phases.
  const agents = o.bodies.map((body, idx) => {
    const persona = s.agents.find((a) => a.name === body.name)!;
    // A notebook when the agent can write in one.
    const notebook = !s.actions || s.actions.includes("note") || o.phases ? new Notebook() : undefined;
    const mind = new LlmMind(o.agentBackends?.[body.name] ?? o.backend, {
      persona, world: s.world, memorySteps: s.mind.memorySteps, temperature: s.mind.temperature, seed: o.seed * 1000 + idx * 100, actions: s.actions, notebook,
    });
    const sum: AgentSummary = { name: body.name, steps: 0, actions: {}, failedActions: 0, noDecision: 0, llmCalls: 0, llmMs: 0, inputTokens: 0, outputTokens: 0, finalInventory: {} };
    return { body, mind, notebook, sum, last: undefined as ActionResult | undefined };
  });

  const loop = async (a: (typeof agents)[number], until: number): Promise<void> => {
    const { body, mind, notebook, sum } = a;
    clock.enter();
    try {
      while (sum.steps < s.budget.stepsPerAgent && clock.now() < until) {
        sum.steps++;
        const obs = body.observe(a.last);
        log.event({ type: "observation", agent: body.name, step: sum.steps, observation: obs });
        let decided;
        try { decided = await mind.decide(obs); } catch (e) {
          log.event({ type: "error", agent: body.name, step: sum.steps, where: "llm", message: (e as Error).message });
          a.last = { ok: false, message: "you hesitated and did nothing" };
          await clock.think([1]); // a failed call still took a call's time
          continue;
        }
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
        if (clock.now() >= until) break;
        const { action, thought } = decided.decision;
        sum.actions[action.action] = (sum.actions[action.action] ?? 0) + 1;
        log.event({ type: "action", agent: body.name, step: sum.steps, action, thought });
        a.last = action.action === "note"
          ? await write(notebook, action.text, until, clock)
          : await body.execute(action, Math.min(s.actionTimeoutSeconds * 1000, Math.max(1000, until - clock.now())));
        if (!a.last.ok) sum.failedActions++;
        log.event({ type: "result", agent: body.name, step: sum.steps, ...a.last });
      }
    } finally { clock.leave(); }
  };

  if (!o.phases) await Promise.all(agents.map((a) => loop(a, deadline)));
  else for (const ph of o.phases) {
    if (clock.now() >= deadline) break;
    await ph.before?.();
    const on = agents.filter((a) => ph.agents.includes(a.body.name));
    for (const a of on) {
      a.mind.setPhase({ brief: ph.brief?.(a.body.name), actions: ph.actions?.(a.body.name), keepMemory: ph.keepMemory });
      a.body.forget?.();
      a.last = undefined;
    }
    log.event({ type: "phase", name: ph.name, agents: ph.agents, seconds: ph.seconds });
    const until = Math.min(deadline, clock.now() + ph.seconds * 1000);
    await Promise.all(on.map((a) => loop(a, until)));
    await ph.after?.();
  }
  for (const a of agents) {
    a.sum.finalInventory = a.body.observe(a.last).inventory;
    log.event({ type: "agent_end", agent: a.body.name, steps: a.sum.steps });
  }
  const summaries = agents.map((a) => a.sum);
  log.writeJson("summary.json", { runId: o.runId, endedAt: new Date(clock.now()).toISOString(), seconds: (clock.now() - o.t0) / 1000, agents: summaries });
  log.event({ type: "run_end" });
  return summaries;
}

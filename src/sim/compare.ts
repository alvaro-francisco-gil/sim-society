import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RunEvent } from "./log.js";

export interface AgentTrace {
  steps: { action: string; ok?: boolean; message?: string; position?: { x: number; y: number; z: number } }[];
  finalInventory: Record<string, number>;
}

export interface Divergence {
  agent: string;
  /** First step (1-based) where the action or its result differs; undefined if none. */
  firstDifferentStep?: number;
  sameFinalInventory: boolean;
  /** Largest distance between the agent's positions at the same step, in blocks. */
  maxPositionGap: number;
}

export function readTraces(runDir: string): Record<string, AgentTrace> {
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const summary = JSON.parse(readFileSync(join(runDir, "summary.json"), "utf8")) as { agents: { name: string; finalInventory: Record<string, number> }[] };
  const traces: Record<string, AgentTrace> = {};
  for (const a of summary.agents) traces[a.name] = { steps: [], finalInventory: a.finalInventory };
  for (const e of events) {
    const t = e.agent ? traces[e.agent] : undefined;
    if (!t) continue;
    const step = (e.step as number) - 1;
    if (e.type === "observation") t.steps[step] = { action: "-", position: (e.observation as { position: AgentTrace["steps"][0]["position"] }).position };
    else if (e.type === "action") t.steps[step].action = JSON.stringify(e.action);
    else if (e.type === "result") Object.assign(t.steps[step], { ok: e.ok, message: e.message });
  }
  return traces;
}

/** Where two runs of the same scenario stop behaving alike, per agent. */
export function compareRuns(a: Record<string, AgentTrace>, b: Record<string, AgentTrace>): Divergence[] {
  return Object.keys(a).filter((n) => b[n]).map((agent) => {
    const [x, y] = [a[agent], b[agent]];
    let firstDifferentStep: number | undefined;
    let maxPositionGap = 0;
    for (let i = 0; i < Math.max(x.steps.length, y.steps.length); i++) {
      const [s, t] = [x.steps[i], y.steps[i]];
      if (firstDifferentStep === undefined && (!s || !t || s.action !== t.action || s.ok !== t.ok || s.message !== t.message)) firstDifferentStep = i + 1;
      if (s?.position && t?.position)
        maxPositionGap = Math.max(maxPositionGap, Math.hypot(s.position.x - t.position.x, s.position.y - t.position.y, s.position.z - t.position.z));
    }
    const inv = (r: Record<string, number>) => JSON.stringify(Object.entries(r).sort());
    return { agent, firstDifferentStep, sameFinalInventory: inv(x.finalInventory) === inv(y.finalInventory), maxPositionGap };
  });
}

/** A judge's table of pairs for the terminal: whole when short, else its largest entries (judge.json keeps all). */
export function pairs(t: Record<string, unknown>, most = 20): string {
  const e = Object.entries(t);
  if (e.length <= most) return JSON.stringify(t);
  const top = e.sort((a, b) => Number(b[1]) - Number(a[1])).slice(0, most);
  return `${e.length} pairs, the largest ${JSON.stringify(Object.fromEntries(top))}`;
}

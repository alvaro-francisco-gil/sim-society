/**
 * The frozen judge: every number an experiment reports comes from here, computed only from a
 * run's own log. Experiments never change this folder. Changing it is its own reviewed change
 * that bumps JUDGE_VERSION, and numbers from different versions are never compared as equals
 * (agent-research, "The judge is frozen").
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Action } from "../agent/actions.js";
import type { Observation } from "../agent/observation.js";
import type { RunEvent } from "../sim/log.js";

export const JUDGE_VERSION = "2"; // 2: the commons trajectory

/** Within this distance (blocks) two agents count as together: the beacon threshold. */
export const COPRESENCE_BLOCKS = 5;
/** A message within this time after another agent's counts as a reply to it. */
export const REPLY_WINDOW_MS = 15_000;

export interface AgentMetrics {
  steps: number;
  actions: Record<string, number>;
  failedActions: number;
  noDecision: number;
  messages: { public: number; private: number; words: number };
  given: number;      // items handed to others
  received: number;   // items handed to this agent by others (by the giver's account)
  stored: number;     // items put into a chest
  taken: number;      // items taken out of a chest
  finalItems: number;
  llm: { calls: number; meanLatencyMs: number; inputTokens: number; outputTokens: number };
}

export interface Judgement {
  judgeVersion: string;
  runId: string;
  agents: Record<string, AgentMetrics>;
  /** Directed edges "from>to": items given. */
  gifts: Record<string, number>;
  /** Directed edges "from>to": messages that reply within REPLY_WINDOW_MS or name the other. */
  conversation: Record<string, number>;
  /** Undirected pairs "a|b": share of the pair's joint observations spent within COPRESENCE_BLOCKS. */
  copresence: Record<string, number>;
  commons: { stored: number; taken: number; net: number };
  /** Gini coefficient of final item counts across agents: 0 equal, near 1 one agent has all. */
  inequality: number;
  /** A grove commons, when the scenario has one: trees standing at the start of each season
   *  (before regrowth from the second on), and at the end. Collapsed: none left standing. */
  grove?: { capacity: number; seasons: { season: number; standingBefore?: number; standing: number }[]; final?: number; collapsed?: boolean };
}

export function gini(xs: number[]): number {
  const n = xs.length, total = xs.reduce((a, b) => a + b, 0);
  if (n < 2 || total === 0) return 0;
  let diff = 0;
  for (const a of xs) for (const b of xs) diff += Math.abs(a - b);
  return diff / (2 * n * total);
}

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const bump = (m: Record<string, number>, k: string, by = 1) => { m[k] = (m[k] ?? 0) + by; };

export function judge(runId: string, events: RunEvent[], finalInventories: Record<string, Record<string, number>>): Judgement {
  const names = Object.keys(finalInventories);
  const agents: Record<string, AgentMetrics> = {};
  for (const n of names) agents[n] = {
    steps: 0, actions: {}, failedActions: 0, noDecision: 0, messages: { public: 0, private: 0, words: 0 },
    given: 0, received: 0, stored: 0, taken: 0,
    finalItems: Object.values(finalInventories[n]).reduce((a, b) => a + b, 0),
    llm: { calls: 0, meanLatencyMs: 0, inputTokens: 0, outputTokens: 0 },
  };
  const gifts: Record<string, number> = {}, conversation: Record<string, number> = {};
  const together: Record<string, number> = {}, seenPair: Record<string, number> = {};
  const pending = new Map<string, Action>();   // agent → its last action, waiting for the result
  const lastSpoke: { agent: string; t: number }[] = [];

  let grove: Judgement["grove"];
  for (const e of events) {
    if (e.type === "world") {
      grove ??= { capacity: Number(e.capacity), seasons: [] };
      if (e.final) { grove.final = Number(e.standing); grove.collapsed = grove.final === 0; }
      else grove.seasons.push({ season: Number(e.season), standingBefore: e.standingBefore as number | undefined, standing: Number(e.standing) });
      continue;
    }
    const a = e.agent ? agents[e.agent] : undefined;
    if (!a || !e.agent) continue;
    if (e.type === "observation") {
      a.steps++;
      const o = e.observation as Observation;
      for (const p of o.nearbyPlayers) {
        if (!agents[p.name]) continue;
        bump(seenPair, pair(e.agent, p.name));
        if (p.distance <= COPRESENCE_BLOCKS) bump(together, pair(e.agent, p.name));
      }
    } else if (e.type === "llm") {
      a.llm.calls++;
      a.llm.meanLatencyMs += Number(e.latencyMs ?? 0);
      a.llm.inputTokens += Number(e.inputTokens ?? 0);
      a.llm.outputTokens += Number(e.outputTokens ?? 0);
    } else if (e.type === "no_decision") a.noDecision++;
    else if (e.type === "action") {
      const act = e.action as Action;
      bump(a.actions, act.action);
      pending.set(e.agent, act);
    } else if (e.type === "result") {
      const act = pending.get(e.agent);
      pending.delete(e.agent);
      if (!act) continue;
      if (!e.ok) { a.failedActions++; continue; }
      if (act.action === "say" || act.action === "whisper") {
        a.messages[act.action === "say" ? "public" : "private"]++;
        a.messages.words += act.text.split(/\s+/).filter(Boolean).length;
        const addressed = act.action === "whisper" ? [act.player] : names.filter((n) => n !== e.agent && act.text.includes(n));
        const repliedTo = lastSpoke.filter((s) => s.agent !== e.agent && e.t - s.t <= REPLY_WINDOW_MS).map((s) => s.agent);
        for (const to of new Set([...addressed, ...repliedTo])) bump(conversation, `${e.agent}>${to}`);
        lastSpoke.push({ agent: e.agent, t: e.t });
      } else if (act.action === "give") {
        a.given += act.count;
        if (agents[act.player]) agents[act.player].received += act.count;
        bump(gifts, `${e.agent}>${act.player}`, act.count);
      } else if (act.action === "store") a.stored += act.count;
      else if (act.action === "take") a.taken += act.count;
    }
  }
  for (const a of Object.values(agents)) if (a.llm.calls) a.llm.meanLatencyMs = Math.round(a.llm.meanLatencyMs / a.llm.calls);
  const copresence: Record<string, number> = {};
  for (const [k, n] of Object.entries(seenPair)) copresence[k] = Math.round(((together[k] ?? 0) / n) * 1000) / 1000;
  const stored = Object.values(agents).reduce((s, a) => s + a.stored, 0);
  const taken = Object.values(agents).reduce((s, a) => s + a.taken, 0);
  return {
    judgeVersion: JUDGE_VERSION, runId, agents, gifts, conversation, copresence,
    commons: { stored, taken, net: stored - taken },
    inequality: Math.round(gini(Object.values(agents).map((a) => a.finalItems)) * 1000) / 1000,
    ...(grove ? { grove } : {}),
  };
}

/** Judges a run directory from its own files. */
export function judgeRun(runDir: string): Judgement {
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const summary = JSON.parse(readFileSync(join(runDir, "summary.json"), "utf8")) as { runId: string; agents: { name: string; finalInventory: Record<string, number> }[] };
  return judge(summary.runId, events, Object.fromEntries(summary.agents.map((a) => [a.name, a.finalInventory])));
}

/**
 * Signals read from a run's log that the judge does not report: attention, conversational
 * rhythm (Collins' mutual focus and entrainment), the spread of a skill, a transmission chain's
 * fidelity, mood contagion and how the population developed. Written as analysis.json after every run and by
 * `pnpm sim analyze <run>`. Not the frozen judge: no experiment reports these numbers until a
 * judge version takes them in (AGENTS.md, "Experiments never change src/judge/").
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { RunEvent } from "../sim/log.js";
import { AttentionAnalysis, analyzeAttention } from "./attention.js";
import { RhythmAnalysis, analyzeRhythm } from "./rhythm.js";
import { DiffusionAnalysis, analyzeDiffusion } from "./diffusion.js";
import { ChainAnalysis, analyzeChain } from "./chain.js";
import { MoodAnalysis, analyzeMood } from "./mood.js";
import { DevelopmentTrend, development, trendOf } from "./development.js";

export const ANALYSIS_VERSION = "3";

export interface Analysis {
  analysisVersion: string;
  runId: string;
  attention: AttentionAnalysis;
  rhythm: RhythmAnalysis;
  /** A diffusion run: who could lay the rule at the end, and through whom it plausibly came. */
  diffusion?: DiffusionAnalysis;
  /** A chain run: each link's grade in order, and what was lost at each hand-over. */
  chain?: ChainAnalysis;
  /** A run with mood reports: each agent's series, and whether mood moved toward the company's. */
  mood?: MoodAnalysis;
  /** How the population developed, window by window: the population-level part (the replay draws the rest). */
  development: DevelopmentTrend;
}

export function analyze(runId: string, events: RunEvent[]): Analysis {
  const diffusion = analyzeDiffusion(events), chain = analyzeChain(events), mood = analyzeMood(events);
  return {
    analysisVersion: ANALYSIS_VERSION, runId, attention: analyzeAttention(events), rhythm: analyzeRhythm(events), development: trendOf(development(events)),
    ...(diffusion ? { diffusion } : {}), ...(chain ? { chain } : {}), ...(mood ? { mood } : {}),
  };
}

export function analyzeRun(runDir: string): Analysis {
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const start = events.find((e) => e.type === "run_start");
  return analyze(String(start?.runId ?? runDir), events);
}

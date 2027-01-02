/**
 * Signals read from a run's log that the judge does not report: attention, conversational
 * rhythm (Collins' mutual focus and entrainment), the spread of a skill, a transmission chain's
 * fidelity, a course's tests, mood contagion, how the population developed and time inside each building. Written as analysis.json after every run and by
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
import { CourseAnalysis, analyzeCourse } from "./course.js";
import { BatteryAnalysis, analyzeBattery } from "./battery.js";
import { MoodAnalysis, analyzeMood } from "./mood.js";
import { DevelopmentTrend, development, trendOf } from "./development.js";
import { ExamAnalysis, analyzeExam } from "./exam.js";
import { WildAnalysis, analyzeWild } from "./wild.js";
import { BuildingsAnalysis, analyzeBuildings } from "./buildings.js";

export const ANALYSIS_VERSION = "4";

export interface Analysis {
  analysisVersion: string;
  runId: string;
  attention: AttentionAnalysis;
  rhythm: RhythmAnalysis;
  /** A diffusion run: who could lay the rule at the end, and through whom it plausibly came. */
  diffusion?: DiffusionAnalysis;
  /** A chain run: each link's grade in order, and what was lost at each hand-over. */
  chain?: ChainAnalysis;
  /** A run with exams (src/sim/exam.ts): what each student can do alone, and who told whom of the rule. */
  exam?: ExamAnalysis;
  /** A course: every test's grades by part, practice, and where the rule was lost (docs/course.md). */
  course?: CourseAnalysis;
  /** A test of the battery: its score, chance and parts (docs/battery.md). */
  battery?: BatteryAnalysis;
  /** A run with mood reports: each agent's series, and whether mood moved toward the company's. */
  mood?: MoodAnalysis;
  /** How the population developed, window by window: the population-level part (the replay draws the rest). */
  development: DevelopmentTrend;
  /** A run with buildings: seconds each agent spent inside each one, and outdoors. */
  buildings?: BuildingsAnalysis;
  /** An open-world run: each life in numbers (docs/wild.md). */
  wild?: WildAnalysis;
}

export function analyze(runId: string, events: RunEvent[]): Analysis {
  const diffusion = analyzeDiffusion(events), chain = analyzeChain(events), course = analyzeCourse(events), battery = analyzeBattery(events), exam = analyzeExam(events), mood = analyzeMood(events), buildings = analyzeBuildings(events), wild = analyzeWild(events);
  return {
    analysisVersion: ANALYSIS_VERSION, runId, attention: analyzeAttention(events), rhythm: analyzeRhythm(events), development: trendOf(development(events)),
    ...(diffusion ? { diffusion } : {}), ...(chain ? { chain } : {}), ...(course ? { course } : {}), ...(battery ? { battery } : {}), ...(exam ? { exam } : {}), ...(mood ? { mood } : {}), ...(buildings ? { buildings } : {}), ...(wild ? { wild } : {}),
  };
}

export const readEvents = (runDir: string): RunEvent[] => readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);

export function analyzeRun(runDir: string): Analysis {
  const events = readEvents(runDir);
  const start = events.find((e) => e.type === "run_start");
  return analyze(String(start?.runId ?? runDir), events);
}

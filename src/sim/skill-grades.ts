/**
 * Skills in a task that grades its goal (teach-skill, a diffusion, a chain: a test laid on a pad): a skill
 * counts as working only if a test backs it up. Every slot the skill laid must read, on the pad the world
 * graded, as the skill laid it and as the pattern wants it (the judge's scoreTest on those slots, exact).
 * The verdict comes from the run's own events, as the economy's payouts do (src/sim/economy.ts), never
 * from what an agent says. Docs: docs/memory.md.
 */
import { existsSync, readFileSync } from "node:fs";
import type { Action } from "../agent/actions.js";
import type { Done, SkillGrade } from "../agent/skills.js";
import { scoreTest } from "../judge/metrics.js";
import type { RunEvent, RunLog } from "./log.js";

/** held: the agent is not told yet (in teach-skill, until after its post-test). */
export interface Verdict { agent: string; name: string; kept: boolean; why: string; grade?: SkillGrade; held?: boolean }

/** The slots a skill's actions lay (from 0) and the block each ends with: the last laid wins. */
export function laidSlots(steps: readonly Action[]): Map<number, string> {
  const laid = new Map<number, string>();
  for (const a of steps) {
    if (a.action === "place_at") laid.set(a.slot - 1, a.block);
    if (a.action === "place_pattern") a.blocks.forEach((b, i) => { if (b !== "empty") laid.set(i, b); });
  }
  return laid;
}

/** Grades skills against the pattern of the task's setup event (setup is logged before the run's loops start). */
export function gradedTask(e: RunEvent): boolean {
  return e.type === "world" && (e.teach === "setup" || e.diffusion === "setup" || e.chain === "setup") && Array.isArray(e.pattern);
}

const testOf = (e: RunEvent): string | undefined =>
  e.type !== "world" || !e.agent || !Array.isArray(e.pad) ? undefined
    : e.teach === "test" ? `${String(e.test)}-test` : e.diffusion === "test" || e.chain === "test" ? "test" : undefined;

interface Pending { agent: string; name: string; period: number; laid: Map<number, string> }

/**
 * Listens to the run's log. Each phase is a period; each action an agent does carries the period it was done
 * in (`period`), so a skill is graded by the test of the phase its pad actions were laid in, and by no other.
 * A skill whose phase ends with no test for its agent (a teacher's demonstration, an agent removed) is dropped.
 * In teach-skill a verdict is held from the agent until after its post-test: told after the pre-test, it would
 * say which pre-test slots were right, feedback no other condition gets. `release` says when an agent may hear.
 */
export class SkillGrades {
  private periods = 0;
  /** Each agent's graded pad, by period. */
  private tests = new Map<string, { test: string; pad: string[] }>();
  private pending: Pending[] = [];
  /** Agents whose held verdicts are out: past their post-test, or every agent once the run ends. */
  private told = new Set<string>();
  /** Agents with verdicts held from them. */
  private held = new Set<string>();

  /** undefined when the run grades no goal: skills keep the world's plain rule. */
  static forRun(log: RunLog, verdict: (v: Verdict) => void, release: (agent: string) => void = () => {}): SkillGrades | undefined {
    if (!existsSync(log.eventsPath)) return undefined;
    const before = readFileSync(log.eventsPath, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as RunEvent);
    const setup = before.find(gradedTask);
    if (!setup) return undefined;
    const g = new SkillGrades(setup.pattern as string[], verdict, setup.teach === "setup", release);
    log.listen((e) => g.onEvent(e));
    return g;
  }

  constructor(private readonly pattern: string[], private verdict: (v: Verdict) => void,
    private readonly holdUntilPost = false, private release: (agent: string) => void = () => {}) {}

  /** The current phase, as a number, for each action done. */
  get period(): number { return this.periods; }

  /** Why a skill made of these actions cannot be graded, if it cannot. */
  check(last: readonly Done[]): string | undefined {
    const onPad = last.filter((d) => laidSlots([d.action]).size);
    if (!onPad.length) return "here a skill counts only if a test backs it up, and none of those actions laid anything on a pad";
    if (new Set(onPad.map((d) => d.period)).size > 1) return "those actions laid on pads in different phases; one test grades one pad";
    return undefined;
  }

  /** A skill saved pending: graded now if its phase's test is already in, else when it comes. */
  submit(agent: string, name: string, last: readonly Done[]): void {
    const period = last.find((d) => laidSlots([d.action]).size)!.period ?? 0;
    this.pending = this.pending.filter((p) => !(p.agent === agent && p.name === name));
    const p: Pending = { agent, name, period, laid: laidSlots(last.map((d) => d.action)) };
    if (period < this.periods) this.decide(p);
    else this.pending.push(p);
  }

  /** At the run's end: whatever is still waiting had no test. */
  end(): void {
    for (const p of this.pending.splice(0)) this.decide(p);
    for (const a of this.held) this.tell(a);
  }

  private tell(agent: string): void {
    this.told.add(agent);
    if (this.held.delete(agent)) this.release(agent);
  }

  private onEvent(e: RunEvent): void {
    if (e.type === "phase" && !e.night) {
      const ended = this.pending.filter((p) => p.period === this.periods);
      this.pending = this.pending.filter((p) => !ended.includes(p));
      this.periods++;
      for (const p of ended) this.decide(p);
      return;
    }
    const test = testOf(e);
    if (!test) return;
    const agent = String(e.agent);
    this.tests.set(`${agent}|${this.periods}`, { test, pad: e.pad as string[] });
    const now = this.pending.filter((p) => p.agent === agent && p.period === this.periods);
    this.pending = this.pending.filter((p) => !now.includes(p));
    for (const p of now) this.decide(p);
    if (this.holdUntilPost && test === "post-test") this.tell(agent);
  }

  private decide(p: Pending): void {
    const t = this.tests.get(`${p.agent}|${p.period}`);
    const held = this.holdUntilPost && !this.told.has(p.agent);
    if (held) this.held.add(p.agent);
    const out = (kept: boolean, why: string, grade?: SkillGrade) => this.verdict({ agent: p.agent, name: p.name, kept, why, ...(grade ? { grade } : {}), ...(held ? { held } : {}) });
    if (!t) return out(false, "no test graded the pad it laid on");
    const slots = [...p.laid.keys()].sort((a, b) => a - b);
    const changed = slots.find((i) => t.pad[i] !== p.laid.get(i));
    if (changed !== undefined) return out(false, `when the ${t.test} graded your pad, slot ${changed + 1} no longer showed what the skill laid there`);
    const pattern = this.pattern;
    const s = scoreTest(slots.map((i) => pattern[i]), slots.map((i) => t.pad[i]));
    const grade: SkillGrade = { test: t.test, slots: slots.map((i) => i + 1), right: s.right, padRight: scoreTest(pattern, t.pad).right, padSlots: pattern.length };
    const n = slots.length;
    return s.exact
      ? out(true, `the ${t.test} backs it up: the ${n === 1 ? "slot" : `${n} slots`} it laid ${n === 1 ? "is" : "are"} right`, grade)
      : out(false, `the ${t.test} does not back it up: ${s.right} of the ${n} slots it laid ${s.right === 1 ? "is" : "are"} right`, grade);
  }
}

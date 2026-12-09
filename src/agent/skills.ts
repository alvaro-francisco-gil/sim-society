/**
 * A skill library, after Voyager (Wang et al., 2023; docs/memory.md): an agent saves a procedure that
 * worked, its last few actions under a name, and later runs it again in one turn. A procedure is saved only
 * if the world says it worked: every action of it succeeded, and at least one changed the world. In a task
 * that grades its goal (a test on a pad), it waits, pending, until the test backs it up (src/sim/skill-grades.ts).
 * The model saying so is never enough. The prompt lists the skills most relevant to the moment, within a token budget.
 */
import { z } from "zod";
import { Action, CHANGES_WORLD } from "./actions.js";
import { approxTokens, bm25, tokens } from "./bm25.js";
import type { MindPart } from "./mind.js";
import type { Observation } from "./observation.js";

export const SkillsConfig = z.object({
  /** At most this many tokens of the skill list in the prompt (about four characters each). */
  promptTokens: z.number().int().min(20).max(2000).default(150),
  /** Past this many skills the least used, oldest first, is dropped. */
  maxSkills: z.number().int().min(1).max(200).default(30),
  /** The longest procedure, in actions. */
  maxSteps: z.number().int().min(1).max(32).default(12),
});
export type SkillsConfig = z.infer<typeof SkillsConfig>;

export interface Skill {
  name: string; description: string; steps: Action[];
  /** What the world answered to each step when the skill was saved: its verification. */
  evidence: string[];
  /** The library's skill count when saved, as an order (skills outlive a run, so no clock is shared). */
  saved: number;
  /** Times it was used, and times every step of it succeeded. */
  uses: number; successes: number;
  /** In a graded task: the test that backed it up (src/sim/skill-grades.ts). */
  grade?: SkillGrade;
}
/** A test's verdict on a skill: the slots it laid (from 1), how many of them the graded pad shows right,
 *  and the whole pad's score. */
export interface SkillGrade { test: string; slots: number[]; right: number; padRight: number; padSlots: number }
/** pending: skills saved in a graded task and waiting for their test; held: verdicts already in that the agent
 *  is not told yet (teach-skill: until after its post-test). Neither is kept past a run. */
export interface SkillsState { saved: number; skills: Skill[]; pending?: Skill[]; held?: Held[] }
/** A verdict the agent is not told yet: the skill, kept or not, and why. */
export interface Held { skill: Skill; kept: boolean; why: string }

/** One action the agent took in this run, and the world's answer; in a graded task, the phase it was done in. */
export interface Done { action: Action; ok: boolean; message: string; period?: number }

/** Actions a skill can hold: the body's, run by the world. Notes, money and the skills themselves are the engine's. */
const IN_A_SKILL: ReadonlySet<Action["action"]> = new Set(["say", "whisper", "go_to_player", "go_to", "collect", "give", "craft", "place", "eat",
  "store", "take", "look_in_chest", "place_at", "place_pattern", "wait"]);

const HEADER = "Skills you have saved (use_skill runs one; each worked when you saved it):";

export class SkillLibrary implements MindPart {
  readonly name = "skills";
  private s: SkillsState;
  /** Verdicts on pending skills the agent has not yet been told. */
  private news: string[] = [];

  constructor(readonly c: SkillsConfig, from?: SkillsState) {
    this.s = from ? structuredClone(from) : { saved: 0, skills: [] };
  }

  get skills(): readonly Skill[] { return this.s.skills; }
  get(name: string): Skill | undefined { return this.s.skills.find((k) => k.name === name); }
  isPending(name: string): boolean { return !!this.s.pending?.some((k) => k.name === name); }
  /** Graded, but the agent is not told the verdict yet; to the agent it still waits. */
  isHeld(name: string): boolean { return !!this.s.held?.some((h) => h.skill.name === name); }

  /**
   * Saves the last `steps` actions done as a skill, if the world says they worked. With `graded`, the task
   * grades its goal: `graded` refuses what no test can grade, and the skill waits, pending, for `resolve`.
   */
  save(name: string, description: string, steps: number, done: readonly Done[], graded?: (last: readonly Done[]) => string | undefined): { ok: boolean; message: string } {
    if (steps > this.c.maxSteps) return { ok: false, message: `a skill holds at most ${this.c.maxSteps} actions` };
    const last = done.slice(-steps);
    if (last.length < steps) return { ok: false, message: `you have done only ${last.length} actions here that a skill can hold` };
    const other = last.findIndex((d) => !IN_A_SKILL.has(d.action.action));
    if (other >= 0) return { ok: false, message: `not saved: action ${other + 1} of those ${steps} was ${last[other].action.action}; a skill holds only actions in the world` };
    const bad = last.findIndex((d) => !d.ok);
    if (bad >= 0) return { ok: false, message: `not saved: action ${bad + 1} of those ${steps} failed (${last[bad].message}); a skill keeps only what worked` };
    if (!last.some((d) => CHANGES_WORLD.has(d.action.action))) return { ok: false, message: "not saved: none of those actions changed the world (talk, walking and waiting alone are not a skill)" };
    const refused = graded?.(last);
    if (refused) return { ok: false, message: `not saved: ${refused}` };
    const skill: Skill = { name, description, steps: last.map((d) => d.action), evidence: last.map((d) => d.message), saved: ++this.s.saved, uses: 0, successes: 0 };
    const what = `${steps} actions: ${skill.steps.map((a) => a.action).join(", ")}`;
    if (graded) {
      this.s.pending = [...(this.s.pending ?? []).filter((k) => k.name !== name), skill];
      return { ok: true, message: `the skill ${name} (${what}) waits for your test: it is kept only if the test shows the slots it laid are right` };
    }
    this.keep(skill);
    return { ok: true, message: `saved the skill ${name} (${what})` };
  }

  /**
   * A test's verdict on a pending skill: kept with its grade, or dropped. The agent is told at its next step;
   * with `hold`, not until `release`, and until then the skill is neither listed nor usable, kept or not.
   */
  resolve(name: string, kept: boolean, why: string, grade?: SkillGrade, hold = false): void {
    const k = this.s.pending?.find((x) => x.name === name);
    if (!k) return;
    this.s.pending = this.s.pending!.filter((x) => x !== k);
    if (!this.s.pending.length) delete this.s.pending;
    const skill = { ...k, ...(grade ? { grade } : {}) };
    if (hold) this.s.held = [...(this.s.held ?? []).filter((h) => h.skill.name !== name), { skill, kept, why }];
    else this.apply({ skill, kept, why });
  }

  /** Every held verdict takes effect, and the agent is told them at its next step. */
  release(): void {
    const held = this.s.held ?? [];
    delete this.s.held;
    for (const h of held) this.apply(h);
  }

  private apply({ skill, kept, why }: Held): void {
    if (kept) this.keep(skill);
    this.news.push(kept ? `Your skill ${skill.name} is kept: ${why}.` : `Your skill ${skill.name} was not kept: ${why}.`);
  }

  private keep(skill: Skill): void {
    const i = this.s.skills.findIndex((k) => k.name === skill.name);
    if (i >= 0) this.s.skills[i] = skill; else this.s.skills.push(skill);
    while (this.s.skills.length > this.c.maxSkills) {
      const least = [...this.s.skills].sort((a, b) => a.successes - b.successes || a.saved - b.saved)[0];
      this.s.skills.splice(this.s.skills.indexOf(least), 1);
    }
  }

  /** Counts a use of a skill, and whether every step of it succeeded. */
  used(name: string, ok: boolean): void {
    const k = this.get(name);
    if (!k) return;
    k.uses++;
    if (ok) k.successes++;
  }

  /** The skills most relevant to the moment (BM25 on name, description and steps), within the budget. */
  recall(o: Observation): string | undefined {
    const ks = this.s.skills, news = this.news;
    this.news = [];
    if (!ks.length) return news.length ? news.join("\n") : undefined;
    const query = [...o.chat.map((c) => c.text), ...(o.seen ?? []), ...(o.world ?? []), o.lastResult?.message ?? "",
      ...Object.keys(o.inventory), ...Object.keys(o.nearbyBlocks)].join(" ");
    const rel = bm25(tokens(query), ks.map((k) => tokens(`${k.name.replace(/[-_]/g, " ")} ${k.description} ${k.steps.map(stepText).join(" ")}`)));
    const order = ks.map((k, i) => ({ k, r: rel[i] })).sort((a, b) => b.r - a.r || b.k.successes - a.k.successes || b.k.saved - a.k.saved);
    const lines: string[] = [];
    let used = approxTokens(HEADER);
    for (const { k } of order) {
      const l = `  - ${k.name}: ${k.description} (${k.steps.map(stepText).join("; ")})`;
      if (used + approxTokens(l) + 1 > this.c.promptTokens) continue;
      used += approxTokens(l) + 1;
      lines.push(l);
    }
    const hidden = ks.length - lines.length;
    return [...news, HEADER, ...lines, ...(hidden ? [`  (${hidden} more not shown here)`] : [])].join("\n");
  }

  state(): SkillsState { return structuredClone(this.s); }
}

/** One step, short: the action and its arguments. */
function stepText(a: Action): string {
  const { action, ...rest } = a;
  return [action, ...Object.values(rest).map((v) => (Array.isArray(v) ? v.join(",") : String(v)))].join(" ");
}

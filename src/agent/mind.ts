import { ChatMessage, LlmBackend } from "../llm/backend.js";
import { z } from "zod";
import { ActionName, Decision, ExamplesMode, NotesMode, actionDocs, firstJsonObject, parseDecision } from "./actions.js";
import { Notebook } from "./notebook.js";
import { HistoryMode, Observation, PromptCaps, observationChanges, renderObservation } from "./observation.js";

export const BRIEFS = ["before", "after", "both"] as const;
export type BriefsMode = (typeof BRIEFS)[number];

export interface Persona { name: string; description: string; temperament?: string }

/** heardChars, seenChars: how much of what was heard and seen one observation shows (renderObservation). */
export interface MindConfig extends PromptCaps {
  /** The whole prompt's budget in characters (fitPrompt); no budget when absent. */
  promptChars?: number | null;
  persona: Persona;
  /** The situation all agents share, from the scenario. */
  world: string;
  memorySteps: number;
  /** How remembered steps are shown: whole, or only what changed since the step before (fitPrompt). */
  history?: HistoryMode;
  /** A note as an action of its own, or beside any action (parseDecision). */
  notes?: NotesMode;
  /** Whether the actions' examples carry values (actionDocs). */
  examples?: ExamplesMode;
  temperature: number;
  /** Tokens it may think for before each reply (a model that can); none when absent. */
  thinkTokens?: number;
  seed?: number;
  /** The actions on offer; all when absent. */
  actions?: readonly ActionName[];
  /** Where a phase's instructions stand in the prompt: before what the mind keeps, after it, or both. */
  briefs?: BriefsMode;
  /** What the agent has written down, shown in every prompt when present. */
  notebook?: Notebook;
  /** What the mind keeps beyond its recent steps (docs/memory.md). */
  parts?: readonly MindPart[];
}

/**
 * Something the mind keeps beyond its recent steps (a memory stream, a skill library; docs/memory.md):
 * a section of the system prompt for the moment, what it learns of each decision, a question it asks
 * out of turn when one falls due, and its state as plain data (a checkpoint's part, and what a life keeps).
 */
export interface MindPart {
  readonly name: string;
  recall?(o: Observation): string | undefined;
  decided?(o: Observation, d: Decision): void;
  /** The instructions of a phase that begins. */
  briefed?(brief: string): void;
  due?(): OutOfTurn | undefined;
  state(): unknown;
}

/** A question a part asks out of turn, the reply's schema, and what it does with a usable reply:
 *  it returns what it stored, for the log. */
export interface OutOfTurn { kind: string; question: string; schema: z.ZodType; take(value: unknown): string[] }

/** How a survey question is answered (src/sim/probes.ts). */
export type ProbeKind = "yes-no" | "scale";

/** A call out of turn (a probe, a night's reflection): what it cost, the replies, and an error
 *  when no reply was usable. */
export interface OffTurn { latencyMs: number; inputTokens: number; outputTokens: number; replies: string[]; error?: string }
export interface ProbeAnswer extends OffTurn { answer?: "yes" | "no" | number; why?: string }
export interface Reflection extends OffTurn { before: string[]; after: string[] }

const YesNo = z.object({ answer: z.enum(["yes", "no"]), why: z.string().max(400).default("") });
const Scale = z.object({ answer: z.coerce.number().int().min(1).max(5), why: z.string().max(400).default("") });
const WriteUp = z.object({ rule: z.union([z.string(), z.array(z.string()).transform((l) => l.join(" "))]).refine((t) => t.trim() !== "", "it is empty") });
const Message = z.object({ text: z.string().trim().min(1).transform((t) => t.slice(0, 300)) });
const Rewrite = z.object({ notebook: z.array(z.string()).max(40) });

/**
 * The messages one call sends: `tail` (the current step, and a retry's exchange) whole, and as many of
 * the most recent remembered steps as fit in `promptChars` beside the system prompt. How many earlier
 * steps are left out is said at the start. Without a budget (runs recorded before it) all are sent.
 * With `history` "changes", the first remembered step sent is whole and each later one shows only what
 * changed since the one before (observationChanges).
 */
export function fitPrompt(system: string, history: readonly ChatMessage[], tail: readonly ChatMessage[], promptChars?: number | null, mode: HistoryMode = "whole"): ChatMessage[] {
  const changed = mode === "changes"
    ? history.map((m, j) => (j >= 2 && m.role === "user" ? { ...m, content: observationChanges(history[j - 2].content, m.content) } : m))
    : history;
  const from = (i: number) => (i < history.length ? [history[i], ...changed.slice(i + 1)] : []);
  if (promptChars == null) return [...from(0), ...tail];
  const chars = (ms: readonly ChatMessage[]) => ms.reduce((n, m) => n + m.content.length, 0);
  const note = (steps: number) => `(${steps} earlier step${steps === 1 ? "" : "s"} not shown)\n`;
  const room = promptChars - system.length - chars(tail);
  let i = 0; // remembered steps are user-assistant pairs: drop the oldest pair until the rest fit
  while (i < history.length && chars(from(i)) + note(history.length / 2).length > room) i += 2;
  const kept = [...from(i), ...tail];
  if (i) kept[0] = { ...kept[0], content: note(i / 2) + kept[0].content };
  return kept;
}

export interface MindStep {
  decision?: Decision;
  attempts: { reply: string; thinking?: string; error?: string; latencyMs: number; inputTokens?: number; outputTokens?: number }[];
}

/** One agent's mind: observation in, one validated action out. Memory is the last N exchanges. */
export class LlmMind {
  private history: ChatMessage[] = [];
  /** Instructions for the current phase of a run (a test, a lesson), when it has phases. */
  private brief?: string;
  /** The parts' sections of the system prompt, recalled for the current decision. */
  private recalled: string[] = [];
  /** Actions held back for now, though the scenario offers them (VillageSide.heldBack). */
  heldBack: readonly ActionName[] = [];
  constructor(private llm: LlmBackend, private c: MindConfig) {}
  private actions(): readonly ActionName[] | undefined { return this.heldBack.length ? this.c.actions?.filter((a) => !this.heldBack.includes(a)) : this.c.actions; }


  /** Starts a new phase: its instructions and actions; the recent steps are forgotten unless kept.
   *  The notebook always stays. */
  setPhase(p: { brief?: string; actions?: readonly ActionName[]; keepMemory?: boolean }): void {
    this.brief = p.brief;
    if (p.actions) this.c = { ...this.c, actions: p.actions };
    if (!p.keepMemory) this.history = [];
    if (p.brief) for (const part of this.c.parts ?? []) part.briefed?.(p.brief);
  }

  /** What the mind holds, as plain data: a checkpoint's part (src/sim/branch.ts). */
  state(): { history: ChatMessage[]; brief?: string; actions?: readonly ActionName[]; parts?: Record<string, unknown> } {
    return {
      history: this.history.map((m) => ({ ...m })), brief: this.brief, actions: this.c.actions ? [...this.c.actions] : undefined,
      ...(this.c.parts?.length ? { parts: this.parts() } : {}),
    };
  }

  /** Puts back the recent steps, instructions and actions of a state(): what an exam set aside (src/sim/run.ts). */
  resume(s: Pick<ReturnType<LlmMind["state"]>, "history" | "brief" | "actions">): void {
    this.history = s.history;
    this.brief = s.brief;
    this.c = { ...this.c, actions: s.actions };
  }

  /** Each part's state, by name: what a life keeps of the mind (src/sim/lives.ts). */
  parts(): Record<string, unknown> {
    return Object.fromEntries((this.c.parts ?? []).map((p) => [p.name, p.state()]));
  }

  /** Asks the questions the parts have due (a reflection), out of turn. */
  async tend(): Promise<(OffTurn & { part: string; kind: string; stored?: string[] })[]> {
    const out: (OffTurn & { part: string; kind: string; stored?: string[] })[] = [];
    for (const p of this.c.parts ?? []) {
      const q = p.due?.();
      if (!q) continue;
      const { value, ...rest } = await this.offTurn(q.question, q.schema);
      const stored = value === undefined ? undefined : q.take(value);
      out.push({ part: p.name, kind: q.kind, ...rest, ...(stored ? { stored } : {}) });
    }
    return out;
  }

  /** Asks a night's questions one after the other (src/agent/sleep.ts), and gives what each cost and what the night did.
   *  A question with no usable reply leaves nothing, and the night goes on. */
  async sleep<T>(night: Generator<OutOfTurn, T>): Promise<{ asked: (OffTurn & { kind: string; stored?: string[] })[]; night: T }> {
    const asked: (OffTurn & { kind: string; stored?: string[] })[] = [];
    for (;;) {
      const n = night.next();
      if (n.done) return { asked, night: n.value };
      const { value, ...rest } = await this.offTurn(n.value.question, n.value.schema);
      asked.push({ kind: n.value.kind, ...rest, ...(value === undefined ? {} : { stored: [...n.value.take(value)] }) });
    }
  }

  systemPrompt(): string {
    const brief = this.brief ? [this.brief] : [], at = this.c.briefs ?? "before";
    return [
      `You are ${this.c.persona.name}, a person living in a Minecraft world with other people.`,
      this.c.persona.description,
      ...(this.c.persona.temperament ? [`Your temperament: ${this.c.persona.temperament}`] : []),
      `The situation: ${this.c.world}`,
      ...(at === "after" ? [] : brief),
      ...(this.c.notebook ? [this.c.notebook.render()] : []),
      ...this.recalled,
      ...(at === "before" ? [] : brief),
      `Each turn you see what you perceive and choose one action.`,
      actionDocs(this.actions(), this.c.notes, this.c.examples),
    ].join("\n\n");
  }

  /** One call out of turn: the agent's own prompt and recent steps, one question, a JSON reply
   *  checked against a schema, one retry. Nothing is added to the agent's memory. */
  private async offTurn<S extends z.ZodType>(question: string, schema: S): Promise<{ value?: z.output<S> } & OffTurn> {
    type T = z.output<S>;
    const tail: ChatMessage[] = [{ role: "user", content: question }];
    const out: { value?: T } & OffTurn = { latencyMs: 0, inputTokens: 0, outputTokens: 0, replies: [] };
    for (let attempt = 0; attempt < 2 && out.value === undefined; attempt++) {
      const system = this.systemPrompt();
      const res = await this.llm.complete({
        system, messages: fitPrompt(system, this.history, tail, this.c.promptChars, this.c.history), temperature: this.c.temperature, thinkTokens: this.c.thinkTokens,
        seed: this.c.seed === undefined ? undefined : this.c.seed + 50 + attempt,
      });
      out.latencyMs += res.latencyMs; out.inputTokens += res.inputTokens ?? 0; out.outputTokens += res.outputTokens ?? 0;
      out.replies.push(res.text);
      try {
        const r = schema.safeParse(firstJsonObject(res.text));
        if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
        out.value = r.data;
        out.error = undefined;
      } catch (e) {
        out.error = (e as Error).message;
        tail.push({ role: "assistant", content: res.text }, { role: "user", content: `That reply was not usable (${out.error}). Answer again with the JSON object only.` });
      }
    }
    return out;
  }

  /** A survey question out of turn: nobody else sees the answer, and it costs no step. */
  async ask(question: string, kind: ProbeKind): Promise<ProbeAnswer> {
    const format = kind === "yes-no"
      ? '{"answer": "yes" or "no", "why": "one short sentence"}'
      : '{"answer": a whole number from 1 (not at all) to 5 (very much), "why": "one short sentence"}';
    const { value, ...rest } = await this.offTurn(
      `A short question, only for you: nobody else will see your answer, and answering takes no time.\n${question}\nReply with one JSON object only: ${format}`,
      kind === "yes-no" ? YesNo : Scale,
    );
    return { ...rest, ...(value ? { answer: value.answer, why: value.why } : {}) };
  }

  /** One choice among options out of turn (a role chosen at the start, src/sim/institution.ts). */
  async choose(question: string, options: readonly string[]): Promise<OffTurn & { answer?: string; why?: string }> {
    const Choice = z.object({ answer: z.enum(options as [string, ...string[]]), why: z.string().max(400).default("") });
    const { value, ...rest } = await this.offTurn(
      `A short question, only for you: answering takes no time.\n${question}\nReply with one JSON object only: {"answer": one of ${options.map((o) => `"${o}"`).join(", ")}, "why": "one short sentence"}`,
      Choice,
    );
    return { ...rest, ...(value ? { answer: value.answer, why: value.why } : {}) };
  }

  /** Night: the agent rewrites its notebook for the days ahead, in at most maxChars. Without a
   *  usable reply the notebook stays as it was. */
  async reflect(day: number, days: number, maxChars: number): Promise<Reflection> {
    const nb = this.c.notebook;
    const before = [...(nb?.entries ?? [])];
    if (!nb) return { before, after: before, latencyMs: 0, inputTokens: 0, outputTokens: 0, replies: [], error: "no notebook" };
    const { value, ...rest } = await this.offTurn(
      `Night falls: day ${day} of ${days} is over, and you sleep until morning. Before you sleep, rewrite your notebook for the days ahead: keep what you will need, add what you learned today, drop what you will not need. Tomorrow you will remember only your notebook.\nReply with one JSON object only: {"notebook": ["a line", "another line"]}, at most ${maxChars} characters in all.`,
      Rewrite,
    );
    return { ...rest, before, after: value ? [...nb.replace(value.notebook, maxChars)] : before };
  }

  /** One message asked for out of turn, to be said to the others. */
  async message(question: string): Promise<OffTurn & { value?: string }> {
    const { value, ...rest } = await this.offTurn(`${question}\nReply with one JSON object only: {"text": "..."}, at most 300 characters.`, Message);
    return { ...rest, ...(value ? { value: value.text } : {}) };
  }

  /** One question out of turn whose answer, one text of at most maxChars, replaces the notebook. Without a
   *  usable reply the notebook stays as it was. */
  async writeUp(question: string, maxChars: number): Promise<Reflection> {
    const nb = this.c.notebook;
    const before = [...(nb?.entries ?? [])];
    if (!nb) return { before, after: before, latencyMs: 0, inputTokens: 0, outputTokens: 0, replies: [], error: "no notebook" };
    const { value, ...rest } = await this.offTurn(`${question}\nReply with one JSON object only: {"rule": "..."}, at most ${maxChars} characters.`, WriteUp);
    return { ...rest, before, after: value ? [...nb.replace([value.rule.trim().slice(0, maxChars)], maxChars)] : before };
  }

  async decide(o: Observation): Promise<MindStep> {
    this.recalled = (this.c.parts ?? []).flatMap((p) => p.recall?.(o) ?? []);
    const user: ChatMessage = { role: "user", content: renderObservation(o, this.c) };
    const tail = [user];
    const step: MindStep = { attempts: [] };
    for (let attempt = 0; attempt < 2 && !step.decision; attempt++) {
      const system = this.systemPrompt();
      const res = await this.llm.complete({
        system, messages: fitPrompt(system, this.history, tail, this.c.promptChars, this.c.history), temperature: this.c.temperature, thinkTokens: this.c.thinkTokens,
        seed: this.c.seed === undefined ? undefined : this.c.seed + attempt,
      });
      try {
        step.decision = parseDecision(res.text, this.actions(), this.c.notes);
        step.attempts.push({ reply: res.text, ...(res.thinking ? { thinking: res.thinking } : {}), latencyMs: res.latencyMs, inputTokens: res.inputTokens, outputTokens: res.outputTokens });
        this.history.push(user, { role: "assistant", content: JSON.stringify({ ...step.decision.action, ...(step.decision.note ? { note: step.decision.note } : {}) }) });
        for (const p of this.c.parts ?? []) p.decided?.(o, step.decision);
      } catch (e) {
        const error = (e as Error).message;
        step.attempts.push({ reply: res.text, ...(res.thinking ? { thinking: res.thinking } : {}), error, latencyMs: res.latencyMs, inputTokens: res.inputTokens, outputTokens: res.outputTokens });
        tail.push({ role: "assistant", content: res.text }, { role: "user", content: `That reply was not usable (${error}). Answer again with one valid JSON action only.` });
      }
    }
    this.history = this.c.memorySteps > 0 ? this.history.slice(-2 * this.c.memorySteps) : []; // slice(-0) keeps everything
    return step;
  }
}

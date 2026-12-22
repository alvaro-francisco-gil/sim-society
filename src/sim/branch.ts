/**
 * Counterfactual branches of a text-twin run: "what if the holder had left at minute 2?". A branch
 * replays its parent up to a virtual time T, writes a checkpoint of the whole state there, applies
 * one change (an agent leaves, the world says something, a live setting changes) and goes on live,
 * as a new run whose manifest names its parent and the change. docs/branches.md.
 *
 * Why replay and not a saved-and-loaded state: at T every agent is part way through a step (an
 * action's time passing, a model call's think time), inside an async loop whose continuation cannot
 * be written to a file. The text twin is sequential on its virtual clock (one agent acts at a time;
 * ties in the order they were scheduled), so given the same model replies it does the same thing
 * every time. Every text run records each agent's replies in replies.jsonl, with a hash of the
 * prompt that produced each; a branch feeds them back in order, checks each prompt's hash, and so
 * reaches exactly the parent's state at T without calling the model. The checkpoint (checkpoint.json)
 * is that state written down: world, every mind's recent steps, notebooks, tallies; two branches of
 * one parent at one T hold the same checkpoint, which the manifest's hash shows.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Completion, CompletionRequest, LlmBackend } from "../llm/backend.js";
import type { Clock } from "./clock.js";
import type { RunEvent } from "./log.js";
import { applyOverride } from "./scenario.js";

/** One model reply as recorded: whose, which call of theirs, when, the prompt's hash, the reply. */
export interface RecordedReply {
  agent: string; n: number; t: number; hash: string;
  text: string; thinking?: string; latencyMs: number; inputTokens?: number; outputTokens?: number;
}

export const REPLIES_FILE = "replies.jsonl";
export const CHECKPOINT_FILE = "checkpoint.json";

/** The prompt's fingerprint: the system prompt and the messages (not the seed or the temperature). */
export function promptHash(req: CompletionRequest): string {
  return createHash("sha256").update(JSON.stringify([req.system, req.messages])).digest("hex").slice(0, 16);
}

/** Wraps one agent's backend and appends every reply to the run's replies.jsonl. */
export class RecordingBackend implements LlmBackend {
  readonly id: string;
  private n = 0;
  constructor(private inner: LlmBackend, private agent: string, private file: string, private clock: Clock, private t0: number) { this.id = inner.id; }
  async complete(req: CompletionRequest): Promise<Completion> {
    const n = this.n++, t = this.clock.now() - this.t0, hash = promptHash(req);
    const res = await this.inner.complete(req);
    const rec: RecordedReply = { agent: this.agent, n, t, hash, text: res.text, ...(res.thinking ? { thinking: res.thinking } : {}), latencyMs: res.latencyMs, inputTokens: res.inputTokens, outputTokens: res.outputTokens };
    appendFileSync(this.file, JSON.stringify(rec) + "\n");
    return res;
  }
}

/** Where a replay stopped matching its parent: the prompt at that call was not the recorded one. */
export interface Divergence { agent: string; n: number; t: number; why: string }

/**
 * One agent's backend in a branch: before T, the parent's replies in order (a scripted backend is
 * called as well, so its own state moves on as it did, and must reply the same); from T, the live
 * backend, with each call's seed moved by the branch's salt so repeats sample differently.
 */
export class BranchBackend implements LlmBackend {
  readonly id: string;
  private n = 0;
  constructor(private live: LlmBackend, private agent: string, private recorded: RecordedReply[],
    private o: { atMs: number; clock: Clock; t0: number; salt: number; onDiverge: (d: Divergence) => void }) { this.id = live.id; }

  private replaying = true;

  async complete(req: CompletionRequest): Promise<Completion> {
    const n = this.n++, t = this.o.clock.now() - this.o.t0;
    if (this.replaying && t < this.o.atMs) {
      const rec = this.recorded[n];
      const why = !rec ? "the parent made no such call" : rec.hash !== promptHash(req) ? "the prompt differs from the parent's" : undefined;
      if (!why) {
        if (this.live.id.startsWith("scripted:")) {
          const res = await this.live.complete(req);
          if (res.text !== rec.text) { this.diverge(n, t, "the scripted policy replied otherwise than in the parent"); return res; }
        }
        return { text: rec.text, ...(rec.thinking ? { thinking: rec.thinking } : {}), latencyMs: rec.latencyMs, inputTokens: rec.inputTokens, outputTokens: rec.outputTokens };
      }
      this.diverge(n, t, why);
    }
    this.replaying = false;
    const salted = this.o.salt && req.seed !== undefined ? { ...req, seed: req.seed + this.o.salt * 1_000_003 } : req;
    return this.live.complete(salted);
  }

  private diverge(n: number, t: number, why: string): void {
    this.replaying = false;
    this.o.onDiverge({ agent: this.agent, n, t, why });
  }
}

/** A run's recorded replies, per agent, in call order. Runs from before replies.jsonl cannot be
 *  branched: their prompts were not fingerprinted, so a replay could not be checked. */
export function readReplies(runDir: string): Record<string, RecordedReply[]> {
  const out: Record<string, RecordedReply[]> = {};
  const file = join(runDir, REPLIES_FILE);
  if (existsSync(file)) {
    for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
      const r = JSON.parse(line) as RecordedReply;
      (out[r.agent] ??= [])[r.n] = r;
    }
    return out;
  }
  throw new Error(`${runDir} has no ${REPLIES_FILE}: it was run before branches existed, and cannot be replayed exactly`);
}

/** What a branch changes at T. */
export interface Change {
  /** Agents who leave at T. */
  remove: string[];
  /** Said by the world at T; every agent hears it from "World". */
  say: string[];
  /** Live settings changed at T (path=value): only what the run reads after T can change. */
  set: string[];
}

export const NO_CHANGE: Change = { remove: [], say: [], set: [] };
export const isNoChange = (c: Change) => !c.remove.length && !c.say.length && !c.set.length;

/** Settings a branch may change at T: the ones the run reads afresh at every step. Everything else
 *  (phases' lengths, the skill, minds' temperature) was fixed when the run started. */
export const LIVE_SETTINGS = ["hearing", "actionTimeoutSeconds", "budget.stepsPerAgent"];

export function checkSet(o: string): void {
  const path = o.slice(0, Math.max(0, o.indexOf("=")));
  if (!LIVE_SETTINGS.some((p) => path === p || path.startsWith(`${p}.`)))
    throw new Error(`--set ${path}: a branch can change only what the run reads after T (${LIVE_SETTINGS.join(", ")}); start a new run for anything else`);
}

/** Applies a set change to the live scenario object. */
export function applySet(scenario: object, o: string): void {
  checkSet(o);
  applyOverride(scenario as Record<string, unknown>, o);
}

/** A short label for a change, for run ids: "remove-Ana", "say", "set-hearing.sayRadius", "control". */
export function changeLabel(c: Change): string {
  if (isNoChange(c)) return "control";
  return [...c.remove.map((n) => `remove-${n}`), ...(c.say.length ? ["say"] : []), ...c.set.map((s) => `set-${s.slice(0, s.indexOf("="))}`)].join("+").replace(/[^A-Za-z0-9.+-]/g, "");
}

/** When the step began in which an agent first said or whispered something, in seconds: branching
 *  there replays everything before that step, and the step's decision is made live. */
export function firstMessageAt(events: RunEvent[], agent: string): number | undefined {
  const e = events.find((x) => x.type === "action" && x.agent === agent && ["say", "whisper"].includes(String((x.action as { action?: string })?.action)));
  if (!e) return undefined;
  const obs = events.find((x) => x.type === "observation" && x.agent === agent && x.step === e.step);
  return (obs ?? e).t / 1000;
}

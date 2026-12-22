import type { AdapterRecord } from "../generations/lineage.js";

export type Role = "user" | "assistant";
export interface ChatMessage { role: Role; content: string }

export interface CompletionRequest {
  system: string;
  messages: ChatMessage[];
  temperature?: number;
  seed?: number;
  maxTokens?: number;
  /** Let a model that can think before it answers do so, in at most this many tokens beyond the reply's. */
  thinkTokens?: number;
}

export interface Completion {
  text: string;
  /** What it thought before answering, never part of `text`. */
  thinking?: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
}

/** Anything that turns a conversation into text. Actions are parsed from the text, so every
 *  backend (vLLM, Claude, a script) is interchangeable and none needs native tool calling. */
export interface LlmBackend {
  /** Stable id written into every run manifest, e.g. "vllm:Qwen/Qwen3-8B-AWQ". */
  readonly id: string;
  /** A LoRA adapter the model thinks with, recorded in the run's manifest (docs/generations.md). */
  readonly adapter?: AdapterRecord;
  complete(req: CompletionRequest): Promise<Completion>;
}

/** Limits concurrent calls to a backend (the model server is the shared bottleneck). */
export class Semaphore {
  private queue: (() => void)[] = [];
  private active = 0;
  constructor(private readonly max: number) {}
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try { return await fn(); } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }
}

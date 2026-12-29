import type { AdapterRecord } from "../generations/lineage.js";
import { Completion, CompletionRequest, LlmBackend, Semaphore } from "./backend.js";

export interface OpenAiCompatibleOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  concurrency?: number;
  /** Extra body fields, e.g. { chat_template_kwargs: { enable_thinking: false } } for Qwen3. */
  extraBody?: Record<string, unknown>;
  timeoutMs?: number;
  /** A LoRA adapter served beside the base model: its name is the model asked for. */
  adapter?: AdapterRecord;
}

/** The most tokens a reply may take, unless a request says otherwise. */
export const REPLY_TOKENS = 400;

/** A reply without the thinking before it. Thinking cut off by the token limit leaves an empty reply,
 *  which the mind answers with its one retry. */
export function splitThinking(content: string, reasoning?: string | null): { text: string; thinking?: string } {
  const end = content.lastIndexOf("</think>");
  const cut = end < 0 && content.trimStart().startsWith("<think>");
  const inside = (cut ? content : content.slice(0, Math.max(0, end))).replace(/^\s*<think>/, "").trim();
  const thinking = (reasoning ?? inside).trim();
  return { text: cut ? "" : end < 0 ? content : content.slice(end + "</think>".length).trim(), ...(thinking ? { thinking } : {}) };
}

/** vLLM, llama.cpp server, Ollama or any server speaking /v1/chat/completions. */
export class OpenAiCompatibleBackend implements LlmBackend {
  readonly id: string;
  readonly adapter?: AdapterRecord;
  /** Whether its requests go before other runs' at a server they share: for a run with people in it, who wait for each reply. */
  first = false;
  private sem: Semaphore;
  get baseUrl(): string { return this.o.baseUrl; }
  constructor(private o: OpenAiCompatibleOptions) {
    this.id = `openai:${o.adapter?.name ?? o.model}`;
    this.adapter = o.adapter;
    this.sem = new Semaphore(o.concurrency ?? 8);
  }

  complete(req: CompletionRequest): Promise<Completion> {
    return this.sem.run(async () => {
      const t0 = Date.now();
      const res = await fetch(`${this.o.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.o.apiKey ?? "local"}` },
        signal: AbortSignal.timeout(this.o.timeoutMs ?? 120_000),
        body: JSON.stringify({
          model: this.o.adapter?.name ?? this.o.model,
          messages: [{ role: "system", content: req.system }, ...req.messages],
          temperature: req.temperature ?? 0.7,
          seed: req.seed,
          max_tokens: (req.maxTokens ?? REPLY_TOKENS) + (req.thinkTokens ?? 0),
          ...this.o.extraBody,
          ...(this.first ? { priority: -1 } : {}),
          ...(req.thinkTokens ? { chat_template_kwargs: { enable_thinking: true } } : {}),
        }),
      });
      if (!res.ok) throw new Error(`${this.id}: HTTP ${res.status} ${await res.text()}`);
      const body = (await res.json()) as {
        choices: { message: { content: string | null; reasoning_content?: string | null } }[];
        usage?: { prompt_tokens: number; completion_tokens: number };
      };
      const m = body.choices[0]?.message;
      return {
        ...splitThinking(m?.content ?? "", m?.reasoning_content),
        latencyMs: Date.now() - t0,
        inputTokens: body.usage?.prompt_tokens,
        outputTokens: body.usage?.completion_tokens,
      };
    });
  }
}

import { Completion, CompletionRequest, LlmBackend } from "./backend.js";

/** Deterministic backend for tests and controls: a function of the request. */
export class ScriptedBackend implements LlmBackend {
  readonly id: string;
  constructor(name: string, private fn: (req: CompletionRequest, call: number) => string) {
    this.id = `scripted:${name}`;
  }
  private calls = 0;
  async complete(req: CompletionRequest): Promise<Completion> {
    return { text: this.fn(req, this.calls++), latencyMs: 0 };
  }
}

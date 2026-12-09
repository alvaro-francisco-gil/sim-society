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

/** A fixed policy, per agent: greet, collect wood, wait, forever. The CLI's
 *  `--backend scripted` and the e2e test. */
export function helloPolicy(): ScriptedBackend {
  const policy = [
    '{"action":"say","text":"Hello, I am here."}',
    '{"action":"collect","block":"oak_log","count":2}',
    '{"action":"wait","seconds":3}',
  ];
  // Per agent, by the name its system prompt opens with: the rest of the prompt changes from step to step
  // when the mind recalls memories (docs/memory.md).
  const steps = new Map<string, number>();
  return new ScriptedBackend("hello-collect-wait", (req) => {
    const me = /^You are (\w+),/.exec(req.system)?.[1] ?? req.system;
    const n = steps.get(me) ?? 0;
    steps.set(me, n + 1);
    return policy[n % policy.length];
  });
}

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

/**
 * A fixed policy, per agent: greet, collect wood, wait, forever. The CLI's `--backend scripted` and the
 * e2e test. In a world of named rooms it first walks into the room its brief names ("Go to the canteen")
 * unless it is there or its last walk failed; a survey question gets a middling answer.
 */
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
    const last = req.messages.at(-1)?.content ?? "";
    if (last.startsWith("A short question, only for you")) return last.includes("from 1 (not at all) to 5") ? '{"answer":3,"why":"scripted"}' : '{"answer":"yes","why":"scripted"}';
    // Not in the room the brief names, and the last walk there was not refused or cut short: go.
    const room = /\bGo to (?:the )?([a-z]+(?:-\d+)?)\b/.exec(req.system)?.[1];
    const here = /^Place: You are in (?:the )?([a-z]+(?: \d+)?)[,.]/m.exec(last)?.[1].replace(" ", "-");
    if (room && /^Rooms: /m.test(last) && here !== room && !/did not get into|closed now/.test(last)) return JSON.stringify({ action: "go_to_room", room });
    const n = steps.get(me) ?? 0;
    steps.set(me, n + 1);
    return policy[n % policy.length];
  });
}

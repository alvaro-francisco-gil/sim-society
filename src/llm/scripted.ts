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
 * unless it is there or its last walk failed; a survey question gets a middling answer. With a team project
 * (src/sim/project.ts) it does what its Project line says next: give its piece to the maker, ask the teacher, craft or smelt, show it. With
 * hunger (src/sim/hunger.ts) it eats the meal when its Hunger line says the meal is ready where it stands.
 * As a stand-in for a person (`--stand-in`, a test of how agents treat a person in a team) it never speaks, and
 * gives its piece only after a teammate has spoken to it.
 */
export function helloPolicy(o: { standIn?: boolean } = {}): ScriptedBackend {
  const policy = [
    o.standIn ? '{"action":"wait","seconds":3}' : '{"action":"say","text":"Hello, I am here."}',
    '{"action":"collect","block":"oak_log","count":2}',
    '{"action":"wait","seconds":3}',
  ];
  // Per agent, by the name its system prompt opens with: the rest of the prompt changes from step to step
  // when the mind recalls memories (docs/memory.md).
  const steps = new Map<string, number>(), spokenTo = new Set<string>();
  return new ScriptedBackend(o.standIn ? "stand-in" : "hello-collect-wait", (req) => {
    const me = /^You are (\w+),/.exec(req.system)?.[1] ?? req.system;
    const last = req.messages.at(-1)?.content ?? "";
    if (last.startsWith("A short question, only for you")) return last.includes("from 1 (not at all) to 5") ? '{"answer":3,"why":"scripted"}' : '{"answer":"yes","why":"scripted"}';
    // Not in the room the brief names, and the last walk there was not refused or cut short: go.
    const room = /\bGo to (?:the )?([a-z]+(?:-\d+)?)\b/.exec(req.system)?.[1];
    const here = /^Place: You are in (?:the )?([a-z]+(?: \d+)?)[,.]/m.exec(last)?.[1].replace(" ", "-");
    if (room && /^Rooms: /m.test(last) && here !== room && !/did not get into|closed now/.test(last)) return JSON.stringify({ action: "go_to_room", room });
    if (/^Hunger: .*Your meal is ready here/m.test(last)) return '{"action":"eat","item":"meal"}';
    const project = /^Project: (.*)$/m.exec(last)?.[1];
    const mates = /you are in team \d+ with (.+?); your team/.exec(project ?? "")?.[1].split(/, | and /) ?? [];
    const heard = (/^Heard:\n((?: {2}.*\n?)*)/m.exec(last)?.[1] ?? "").split("\n").map((l) => /^ {2}(\w+)/.exec(l)?.[1]);
    if (heard.some((n) => n && mates.includes(n))) spokenTo.add(me);
    const next = projectStep(project, !o.standIn || spokenTo.has(me), !o.standIn);
    if (next?.includes('"give"')) spokenTo.delete(me);
    if (next) return next;
    const n = steps.get(me) ?? 0;
    steps.set(me, n + 1);
    return policy[n % policy.length];
  });
}

/** The next step a Project line names (src/sim/project.ts), as an action; undefined when it names none. */
function projectStep(line: string | undefined, mayGive: boolean, mayAsk: boolean): string | undefined {
  if (!line) return undefined;
  const make = /Next: (craft|smelt) (\d+) (\w+)/.exec(line);
  if (make) return JSON.stringify({ action: make[1], item: make[3], count: Number(make[2]) });
  const ask = /whisper to (\w+) \(ask the teacher\)/.exec(line);
  if (ask && mayAsk) return JSON.stringify({ action: "whisper", player: ask[1], text: "How do we make it?" });
  const show = /walk up to (\w+) \(go_to_player\)/.exec(line);
  if (show) return JSON.stringify({ action: "go_to_player", player: show[1] });
  const give = /(\w+) needs your (\d+) (\w+)/.exec(line);
  if (give && mayGive) return JSON.stringify({ action: "give", player: give[1], item: give[3], count: Number(give[2]) });
  return undefined;
}

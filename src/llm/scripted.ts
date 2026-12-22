import { applyRule, rng } from "../sim/teach.js";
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
 * e2e test. In a world of named rooms it first walks into the room its brief names ("Go to the canteen", "The
 * timetable says: lunch in the canteen", "your team works in classroom-2") unless it is there or its last walk
 * failed; a survey question gets a middling answer. With a team project (src/sim/project.ts) it does what its
 * Project line says next: give its piece to the maker, ask the teacher, craft or smelt, show it; in a period that
 * names no room, a quest only the teacher knows is read on the shelf instead (study, walking to the shelf's room
 * first); a piece the team no longer holds is gathered where the field guide says (read on the shelf first). As the teacher, it whispers back the recipe of the asker's quest. With hunger (src/sim/hunger.ts) it eats
 * the food its Hunger line says to eat now.
 * In a test on a pad (src/sim/teach.ts) it lays the rule if its prompt holds it, its notebook say, else a guess.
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
    const slot = padStep(me, req.system, last);
    if (slot) return slot;
    // Not in the room the brief names, and the last walk there was not refused or cut short: go.
    const room = /\b(?:Go to|timetable says: [a-z -]+ in|works in) (?:the )?([a-z]+(?:-\d+)?)\b/.exec(req.system)?.[1];
    const here = /^Place: You are in (?:the )?([a-z]+(?: \d+)?)[,.]/m.exec(last)?.[1].replace(" ", "-");
    if (room && /^Rooms: /m.test(last) && here !== room && !/did not get into|closed now/.test(last)) return JSON.stringify({ action: "go_to_room", room });
    const food = /^Hunger: .*eat it now, (\{"action":"eat","item":"[a-z_]+"\})/m.exec(last)?.[1];
    if (food) return food;
    const project = /^Project: (.*)$/m.exec(last)?.[1];
    const asker = /^ {2}(\w+) \(to you only\): /m.exec(last)?.[1];
    if (asker && /^Your role: teacher\./m.test(req.system) && project) {
      const recipe = teacherRecipe(project, asker);
      if (recipe) return JSON.stringify({ action: "whisper", player: asker, text: recipe });
    }
    const study = /read it on the ([a-z-]+)'s shelf \(study\)/.exec(project ?? "")?.[1];
    if (study && !room && !o.standIn) return here === study ? '{"action":"study"}' : JSON.stringify({ action: "go_to_room", room: study });
    const gather = gatherStep(project, last);
    if (gather && !room && !o.standIn) return gather;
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

/** The teacher's Project line: the recipe of the quest the asker's team is on, if the asker is in a team. */
function teacherRecipe(line: string, asker: string): string | undefined {
  for (const m of line.matchAll(/team \d+ \(([^)]*)\) in [\w-]+, on quest (\d+) of/g)) {
    if (!m[1].split(/, | and /).includes(asker)) continue;
    return new RegExp(` ${m[2]}\\. (.*?\\.)(?= \\d+\\. |$)`).exec(line)?.[1];
  }
  return undefined;
}

/**
 * A piece the team no longer holds (src/sim/project.ts, missingWords), gathered: the field guide read, walk to its
 * place in the grounds and collect it there; not read yet, read it on the shelf.
 */
function gatherStep(line: string | undefined, last: string): string | undefined {
  const lost = /no longer holds? (\d+) (\w+) \((?:cut|mine|pick) \w+ in (the \w+)\)/.exec(line ?? "");
  if (!lost) return undefined;
  const at = new RegExp(`${lost[3]}, [^;]*? around x (-?\\d+) z (-?\\d+)`).exec(line ?? "");
  if (!at) {
    const shelf = /the field guide on the ([a-z-]+)'s shelf/.exec(line ?? "")?.[1];
    const here = /^Place: You are in (?:the )?([a-z]+(?: \d+)?)[,.]/m.exec(last)?.[1].replace(" ", "-");
    return shelf ? (here === shelf ? '{"action":"study"}' : JSON.stringify({ action: "go_to_room", room: shelf })) : undefined;
  }
  const pos = /^Position: (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/m.exec(last);
  const [x, z] = [Number(at[1]), Number(at[2])];
  if (pos && Math.hypot(Number(pos[1]) - x, Number(pos[3]) - z) > 12) return JSON.stringify({ action: "go_to", x, y: Math.round(Number(pos[2])), z });
  return JSON.stringify({ action: "collect", block: lost[2], count: Math.min(8, Number(lost[1])) });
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

/**
 * A test on a pad ("TEST, ALONE.", src/sim/teach.ts): the first empty slot filled as the rule wants when the prompt holds
 * the rule in describeRule's words, else with a guess of its own (seeded by name, slot and test); a full pad is left alone.
 */
function padStep(me: string, system: string, last: string): string | undefined {
  const test = /TEST, ALONE\..*? pad of (\d+) slots[^:]*?(laid on sand)?\. Lay .*?The blocks are ([a-z_, ]+)\. ([^.]*)/.exec(system);
  if (!test) return undefined;
  const n = Number(test[1]), kinds = test[3].split(", "), ground = test[2] ? "sand" : "smooth_stone";
  const sequence = /repeat the sequence ([a-z_, ]+) over and over/.exec(system)?.[1].split(", ");
  const rule = sequence && { level: 0, sequence, end: /The last slot always gets ([a-z_]+) instead/.exec(system)?.[1], reverseOnSand: /On a pad laid on sand, lay the whole pattern in reverse/.test(system) };
  const seed = (slot: number) => [...`${me} ${slot} ${test[4]}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  const want = rule ? applyRule(rule, n, ground) : Array.from({ length: n }, (_, i) => kinds[Math.floor(rng(seed(i))() * kinds.length)]);
  if (/"action":"place_pattern"/.test(system)) return / 0 filled|slot 1 empty/.test(last) ? JSON.stringify({ action: "place_pattern", blocks: want }) : '{"action":"wait","seconds":10}';
  const empty = Number(/^World: .*?\bslot (\d+) empty/m.exec(last)?.[1] ?? 0);
  return empty ? JSON.stringify({ action: "place_at", block: want[empty - 1], slot: empty }) : '{"action":"wait","seconds":10}';
}

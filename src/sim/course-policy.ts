/**
 * A scripted course (`--backend scripted`), which shows that the steps, the notebook and the grading work with
 * no model. The first learner knows the rule, the last guesses (with two learners or more), and any between
 * lay only what their own prompt tells them of it: written in the brief, said by the teacher or another
 * learner, or kept in the notebook. The teacher says the rule sentence by sentence, or lays it.
 */
import { ScriptedBackend } from "../llm/scripted.js";
import { WOOL } from "../world/minecraft/pad.js";
import { SeededCourse, courseRule } from "./course.js";
import { Rule, applyRule, rng, ruleParts } from "./teach.js";

/** The parts of a rule a text states in ruleParts' own sentences. */
export function readParts(text: string): string[] {
  return [/Starting at slot 1, repeat the sequence [a-z_, ]+ over and over, up to the last slot\./, /The last slot always gets [a-z_]+ instead\./,
    /On a pad laid on sand, lay the whole pattern in reverse: [^.]*\./].flatMap((re) => re.exec(text)?.[0] ?? []);
}

/** The rule those sentences make, as far as they go; undefined without the sequence. */
export function readRule(text: string): Rule | undefined {
  const parts = readParts(text).join(" "), sequence = /sequence ([a-z_, ]+?) over/.exec(parts)?.[1].split(", ");
  if (!sequence) return undefined;
  const end = /last slot always gets ([a-z_]+)/.exec(parts)?.[1], reverseOnSand = parts.includes("On a pad laid on sand");
  return { level: reverseOnSand ? 3 : end ? 2 : 1, sequence, ...(end ? { end } : {}), reverseOnSand };
}

export type CourseRole = "knows" | "guesses" | "listens";
export function defaultRoles(c: SeededCourse): Record<string, CourseRole> {
  return Object.fromEntries(c.learners.map((n, i) => [n, i === 0 ? "knows" : i === c.learners.length - 1 ? "guesses" : "listens"]));
}

const WAIT = '{"action":"wait","seconds":15}';

export function coursePolicy(c: SeededCourse, roles: Record<string, CourseRole> = defaultRoles(c)): ScriptedBackend {
  const truth = courseRule(c), random = rng(c.rule.seed + 77);
  /** What each agent has said since its brief changed. */
  const said = new Map<string, { brief: string; parts: Set<string> }>();
  return new ScriptedBackend("course", (req) => {
    const me = /^You are (\w+),/.exec(req.system)![1], teacher = me === c.teacher, role = teacher ? "listens" : roles[me];
    const last = req.messages.at(-1)!.content;
    const offers = (a: string) => req.system.includes(`{"action":"${a}"`);
    const known = role === "knows" ? ruleParts(truth) : role === "guesses" ? [] : readParts([req.system, ...req.messages.map((m) => m.content)].join("\n"));
    if (last.includes('{"rule": "..."}')) return JSON.stringify({ rule: known.join(" ") || "I do not know the rule." });
    if (last.includes('{"text": "..."}')) return JSON.stringify({ text: known.join(" ").slice(0, 300) || "I do not know the rule." });

    const notebook = /Your notebook \(only you[\s\S]*?(?=\n\n)/.exec(req.system)?.[0] ?? "";
    const unwritten = teacher ? undefined : known.find((p) => !notebook.includes(p));
    if (offers("note") && unwritten) return JSON.stringify({ action: "note", text: unwritten });

    // Lay the pad in front of one (the last the World line names): its first empty slot, by what one knows of
    // the rule, else at random.
    const world = /^World: (.*)$/m.exec(last)?.[1] ?? "", pad = world.slice(Math.max(world.lastIndexOf("your pad"), world.lastIndexOf("the practice pad")));
    const slot = /slot (\d+) empty/.exec(pad)?.[1];
    if (offers("place_at") && slot) {
      const n = Math.max(...[...pad.matchAll(/slot (\d+) /g)].map((m) => Number(m[1])));
      const where = /^[a-z ]+pad \(\d+ slots, on ([a-z ]+)\)/.exec(pad)?.[1] ?? /laid on (sand|smooth stone)|practice pad \(\d+ slots, on ([a-z ]+)\)/.exec(req.system.slice(Math.max(0, req.system.search(/TEST, ALONE|Teach it to/))))?.slice(1).find(Boolean);
      const rule = role === "knows" ? truth : role === "listens" ? readRule(known.join(" ")) : undefined;
      return JSON.stringify({ action: "place_at", block: rule ? applyRule(rule, n, where === "sand" ? "sand" : "smooth_stone")[Number(slot) - 1] : WOOL[Math.floor(random() * c.rule.kinds)], slot: Number(slot) });
    }
    if (role === "guesses") return WAIT;
    // The teacher, and learners talking among themselves, say what they know, each part once.
    if (offers("say") && (teacher || req.system.includes("\nTALK. "))) {
      const brief = req.system.split("\n\nYour notebook")[0];
      if (said.get(me)?.brief !== brief) said.set(me, { brief, parts: new Set() });
      const s = said.get(me)!.parts, next = known.find((p) => !s.has(p));
      if (next) { s.add(next); return JSON.stringify({ action: "say", text: next }); }
    }
    return '{"action":"wait","seconds":5}';
  });
}

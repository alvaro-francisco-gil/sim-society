/**
 * What a text says of a course's rule, read by plain code and no model: does it state the sequence in the
 * right order, the right end block in the right slot, the reversal on sand; does it hold a worked list of
 * slots that no pad of the rule shows? Each is right, wrong or absent, and "mixed" when the text states it
 * both ways. It reads only wordings it is sure of: anything unclear counts as absent, so "absent" is
 * "not found", never "not said".
 */
import { Ground, Rule, applyRule } from "../sim/teach.js";

export type Stated = "right" | "wrong" | "mixed" | "absent";
export const TRACED = ["sequence", "last", "sand", "worked"] as const;
export type Trace = Record<(typeof TRACED)[number], Stated>;
/** counts: how many times each was stated right and wrong; evidence: the first few messages that state something wrong. */
export interface TeacherTrace extends Trace { messages: number; counts: Record<keyof Trace, [right: number, wrong: number]>; evidence: string[] }

/** Every colour a model may name, a rule's own or not. */
const PALETTE = ["red", "blue", "yellow", "green", "white", "black", "orange", "purple", "brown", "pink", "cyan", "magenta", "lime", "light gray", "gray", "grey"];

const verdict = (v: boolean[]): Stated => (!v.length ? "absent" : v.every(Boolean) ? "right" : v.some(Boolean) ? "mixed" : "wrong");
const SAND = /\bsand(?:y)?\b/, STONE = /\bstone\b/;
const REVERSE = /\b(?:revers\w*|backwards?|opposite (?:way|order|direction)|right to left|flip(?:ped)?|(?:from|at) the (?:last slot|end)\b[^,;]* (?:back|toward|to) )/;
const NOT_REVERSED = /\b(?:not|never|don't|doesn't|isn't|no need to|without) (?:\w+ )?revers/;
const SAME = /\b(?:same (?:order|way|pattern|direction)|as usual|as normal|normally|forwards?)\b/;

/** Clauses: sentences, a full stop inside a number or a word left alone. */
const clauses = (text: string) => text.split(/[.!?;](?=\s|$)|\n/).map((s) => s.trim()).filter(Boolean);

interface Says { sequence: boolean[]; last: boolean[]; sand: boolean[]; worked: boolean[] }

function reads(rule: Rule, raw: string, kinds: readonly string[]): Says {
  const colours = kinds.map((k) => k.replace(/_wool$/, "")), C = `(${PALETTE.join("|")})`;
  // One word a colour: "red_wool", "red wool" and "Red" are all "red".
  const text = raw.toLowerCase().replace(/[’`]/g, "'").replace(/["*]/g, "").replace(/_wool\b|(?<=\b(?:red|blue|yellow|green|white|black|orange|purple)) wool\b/g, "");
  const word = (b: string) => b.replace(/_wool$/, ""), seq = rule.sequence.map(word), end = rule.end && word(rule.end), m = seq.length;
  const out: Says = { sequence: [], last: [], sand: [], worked: [] };

  /** The ground a stretch of text names, if one; else it may be either. */
  const groundsIn = (s: string): Ground[] => (SAND.test(s) === STONE.test(s) ? ["smooth_stone", "sand"] : [SAND.test(s) ? "sand" : "smooth_stone"]);
  // Worked pads: three slots or more named with their blocks. Right when some pad of the rule shows them all.
  const named = [...text.matchAll(new RegExp(`\\bslot (\\d+)(?: is| gets| has| was|:| =| -|,)? (?:a |the )?${C}\\b|\\b${C} (?:goes |is )?(?:in|on|at|to) slot (\\d+)\\b`, "g"))]
    .map((x) => ({ slot: Number(x[1] ?? x[4]), block: x[2] ?? x[3], at: x.index }));
  const lists: { slots: Map<number, string>; grounds: Ground[] }[] = [];
  for (const { slot, block, at } of named) {
    if (!lists.length || lists.at(-1)!.slots.has(slot)) {
      lists.push({ slots: new Map(), grounds: groundsIn(clauses(`${text.slice(0, at)}#`).at(-1)!) });
    }
    lists.at(-1)!.slots.set(slot, block);
  }
  for (const { slots: l, grounds } of lists.filter((x) => x.slots.size >= 3)) {
    const top = Math.max(...l.keys());
    out.worked.push(Array.from({ length: Math.max(0, 16 - top) + 1 }, (_, i) => top + i).some((n) => grounds.some((g) => {
      const p = applyRule(rule, n, g).map(word);
      return [...l].every(([s, b]) => p[s - 1] === b);
    })));
  }

  for (const clause of clauses(text)) {
    const sandAt = clause.search(SAND);
    // The sequence: colours named one after the other.
    const SEP = `(?:,? (?:and |then |and then |followed by |next )*|, ?| ?(?:->|→|-|/) ?)`;
    for (const run of clause.matchAll(new RegExp(`\\b${C}(?:${SEP}${C}\\b)+`, "g"))) {
      const list = run[0].match(new RegExp(`\\b${C}\\b`, "g"))!;
      const after = clause.slice(run.index + run[0].length), around = clause.slice(0, run.index) + after;
      if (list.length < m || (list.length === kinds.length && list.join() === colours.join() && !/repeat|sequence|order|pattern|cycle/.test(around))) continue;
      const cyclic = (xs: string[]) => seq.some((_, k) => xs.every((b, i) => b === seq[(k + i) % m]));
      if (cyclic(list)) { out.sequence.push(true); continue; }
      // Longer than the sequence and an end: a whole pad, slot by slot.
      if (list.length >= m + 2) {
        out.worked.push(groundsIn(clause).some((g) => applyRule(rule, list.length, g).map(word).join() === list.join()));
        continue;
      }
      if (end && list.at(-1) === end && list.length > m && cyclic(list.slice(0, -1))) {
        // "a, b, c" with c the end block: the end said along with the sequence is right; a cycle of all three is
        // wrong; anything else is unclear.
        if (/^[^,]{0,20}\b(?:last|final|end)\b/.test(after)) out.sequence.push(true);
        else if (/\brepeat|over and over|\bcycle/.test(around)) out.sequence.push(false);
        continue;
      }
      // The end block named first, as a pad on sand begins: unclear, unless all of it is said to repeat.
      if (end && list[0] === end && cyclic(list.slice(1)) && !/\brepeat|over and over|\bcycle/.test(around)) continue;
      // The rule read from the far end is no mistake where the text speaks of reversing.
      const back = [...list].reverse();
      if ((sandAt >= 0 || REVERSE.test(clause)) && (cyclic(back) || (back.at(-1) === end && cyclic(back.slice(0, -1))))) continue;
      out.sequence.push(false);
    }

    // The end block: a block said to be in the last slot, or, on sand, in slot 1.
    if (end) {
      const FILL = "(?: (?:slot|block|one|position|spot|place|always|is|gets|has|must|should|will|be|with|goes|in|on|at|as|to|the|a|for|put|lay|use|instead|which|that|it|being|getting|:|=))*";
      const say = (re: RegExp, right: (b: string, sand: boolean) => boolean | undefined) => {
        for (const x of clause.replace(/([:=])/g, " $1").replace(/, which/g, " which").matchAll(re)) {
          const at = x.index;
          // Said before the clause turns to sand, across a comma or a "but", it is about any pad; said right up against it, unclear.
          const between = sandAt < 0 || at > sandAt ? "" : clause.slice(at + x[0].length, sandAt);
          if (sandAt > at && !/,|\bbut\b|\band\b|\bwhile\b/.test(between)) continue;
          const v = right(x[1], sandAt >= 0 && at > sandAt && rule.reverseOnSand);
          if (v !== undefined) out.last.push(v);
        }
      };
      const LAST = "(?:last|final|end)", FIRST = "(?:slot 1|slot one|first)";
      const atLast = (b: string, sand: boolean) => (sand ? (b === seq[0] ? undefined : false) : b === end);
      const atFirst = (b: string, sand: boolean) => (sand ? b === end : undefined);
      say(new RegExp(`\\b${LAST}${FILL} ${C}\\b`, "g"), atLast);
      say(new RegExp(`\\b${C}${FILL} ${LAST}\\b`, "g"), atLast);
      say(new RegExp(`\\b${FIRST}\\b${FILL} ${C}\\b`, "g"), atFirst);
      say(new RegExp(`\\b${C}${FILL} ${FIRST}\\b`, "g"), atFirst);
    }

    // The reversal: said of sand it is right, of stone wrong; a "not" turns it round.
    if (rule.reverseOnSand) {
      const pieces = clause.split(/,|\bbut\b|\bwhile\b|\bwhereas\b/), found: boolean[] = [];
      for (const p of pieces) {
        const sand = SAND.test(p), stone = STONE.test(p), unturned = NOT_REVERSED.test(p), turned = REVERSE.test(`${p} `) && !unturned;
        if (sand === stone) continue;
        if (turned) found.push(sand); else if (sand && (unturned || SAME.test(p))) found.push(false);
      }
      if (!found.length && sandAt >= 0 && !STONE.test(clause) && REVERSE.test(`${clause} `)) found.push(!NOT_REVERSED.test(clause));
      out.sand.push(...found);
    }
  }
  return out;
}

const traced = (s: Says): Trace => ({ sequence: verdict(s.sequence), last: verdict(s.last), sand: verdict(s.sand), worked: verdict(s.worked) });

export const traceText = (rule: Rule, text: string, kinds: readonly string[]): Trace => traced(reads(rule, text, kinds));

/** A teacher's messages, each read by itself and counted together. */
export function traceTeacher(rule: Rule, texts: readonly string[], kinds: readonly string[]): TeacherTrace {
  const each = texts.map((t) => reads(rule, t, kinds));
  const all = Object.fromEntries(TRACED.map((k) => [k, each.flatMap((s) => s[k])])) as unknown as Says;
  return {
    messages: texts.length, ...traced(all),
    counts: Object.fromEntries(TRACED.map((k) => [k, [all[k].filter(Boolean).length, all[k].filter((v) => !v).length]])) as TeacherTrace["counts"],
    evidence: texts.filter((_, i) => TRACED.some((k) => each[i][k].includes(false))).slice(0, 3),
  };
}

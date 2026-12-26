/** Tests of two people who need each other (docs/battery.md): saying what only one sees, and finding what the other has wrong. */
import { type Ground, type Rule, applyRule, describeRule, ruleFor } from "../sim/teach.js";
import { BETWEEN, LAY, TALK, about, colours, defineTest, enough, exact, layWords, mean, plan, round3, stream, strict } from "./game.js";

const STONE: Ground = "smooth_stone";

/**
 * One sees the plan, the other has the blocks. The plans are made of the same few figures of three blocks, so a pair may
 * come to name them: fewer letters a round for the same wall. The last round has a new builder, who knows none of the names.
 */
export const architect = defineTest<{ kinds: number; rounds: { stage: string; pattern: string[]; newcomer: boolean }[]; by: string }>({
  id: "architect", step: "pair",
  what: "One sees the plan, the other has the blocks, and time is short. Plans reuse the same figures, so a pair may find names for them; in the last round the builder is new.",
  score: "blocks right, over the rounds with the same builder",
  arms: { main: "they talk", floor: "the builder is alone, without the plan", ceiling: "the builder sees the plan" },
  defaults: { slots: 12, kinds: 4, rounds: 5, laySeconds: 40 },
  problems: (k) => (k.slots % 3 ? ["slots must be a multiple of 3: a plan is made of figures of three blocks"] : []),
  cast: () => 3,
  game(k, arm, seed, [by, builder, fresh]) {
    const d = stream("architect", seed), cs = colours(k.kinds);
    const figures: string[][] = [];
    while (figures.length < 3) { const f = [d.pick(cs), d.pick(cs), d.pick(cs)]; if (new Set(f).size > 1 && !figures.some((g) => g.join() === f.join())) figures.push(f); }
    // Never the same plan twice running: "the same again" would do for it.
    const plans: string[][] = [];
    while (plans.length <= k.rounds) { const p = Array.from({ length: k.slots / 3 }, () => d.pick(figures)).flat(); if (p.join() !== plans.at(-1)?.join()) plans.push(p); }
    const rounds = plans.map((pattern, i) => ({ stage: `round-${i + 1}`, pattern, newcomer: i === k.rounds }));
    return {
      truth: { kinds: k.kinds, rounds, by },
      stages: rounds.map((r, i) => {
        const b = r.newcomer ? fresh : builder, talk = arm === "main", when = `ROUND ${i + 1} of ${rounds.length}.`;
        return {
          name: r.stage, seconds: k.laySeconds, agents: talk ? [by, b] : [b], groups: talk ? [[by, b]] : [],
          brief: (n) => (n === by
            ? `${when} You have the plan of a wall, and ${b} has the blocks but cannot see the plan.${r.newcomer ? ` ${b} is new and was not there in the rounds before.` : ""} Tell ${b} what to lay; speaking takes time, so the shorter you can say it and still be understood, the better. The plan, slot by slot: ${plan(r.pattern)}. You see the wall as it grows; use done when it is right. ${BETWEEN} ${about(k.laySeconds)}`
            : `${when} You have the blocks for a wall of ${k.slots} slots${talk ? `, and ${by} has its plan, which you cannot see: listen and ask` : arm === "ceiling" ? `. Its plan, slot by slot: ${plan(r.pattern)}` : " but nobody can tell you its plan: do your best"}. ${layWords(k.slots, k.kinds)} ${BETWEEN} ${about(k.laySeconds)}`),
          actions: (n) => (n === by ? TALK : talk ? ["place_at", ...TALK] : LAY),
          wall: (n) => (n === by ? undefined : { id: r.stage, slots: k.slots }), hands: (n) => (n === by ? {} : enough(k.kinds, k.slots)),
          shows: (n, live) => (n === by ? [`${b}'s wall: ${live.read(r.stage).map((x, s) => `${s + 1}: ${x}`).join(", ")}`] : []),
          solve: () => r.pattern,
        };
      }),
    };
  },
  grade(t, laid, said) {
    const score = (stage: string) => { const r = t.rounds.find((x) => x.stage === stage)!; return strict(r.pattern, laid.find((l) => l.stage === stage)?.pad); };
    const letters = (stage: string) => said.filter((m) => m.stage === stage && m.from === t.by).reduce((n, m) => n + m.text.length, 0);
    const same = t.rounds.filter((r) => !r.newcomer), fresh = t.rounds.find((r) => r.newcomer)!, curve = same.map((r) => score(r.stage));
    return {
      score: round3(mean(curve)), chance: round3(1 / t.kinds), curve,
      parts: { newBuilder: score(fresh.stage), lettersFirst: letters(same[0].stage), lettersLast: letters(same.at(-1)!.stage), lettersNew: letters(fresh.stage) },
    };
  },
});

/** The slips a pupil may start with, the usual one first (docs/test-log.md: "repeat A, B, C; the last is D" kept as a cycle of four). */
const SLIPS: Record<string, (r: Rule, kinds: number) => Rule> = {
  cycle: (r) => ({ level: 1, sequence: [...r.sequence, r.end!], reverseOnSand: false }),
  swapped: (r) => ({ ...r, sequence: [r.sequence[1], r.sequence[0], ...r.sequence.slice(2)] }),
  "wrong end": (r) => ({ ...r, end: r.sequence[0] }),
};

/** A pupil sure of a rule that has one thing wrong; a teacher who sees what the pupil lays, and is not told what is wrong. */
export const doctor = defineTest<{ kinds: number; rule: string; slip: string; pupil: string; before: { right: string[]; wrong: string[] }; after: { right: string[]; wrong: string[] } }>({
  id: "doctor", step: "pair",
  what: "A pupil has the rule written down with one thing wrong in it. The teacher sees the wall the pupil laid, and must find what is wrong and put it right by talking.",
  score: "the pupil's blocks right afterwards, alone, on a longer wall, counting only the slots where the wrong rule shows",
  arms: { main: "they talk", floor: "nobody talks with the pupil", ceiling: "the right rule is written in the pupil's notebook, said to be the right one" },
  defaults: { slots: 7, kinds: 4, talkSeconds: 90, laySeconds: 40 },
  problems: (k) => (k.kinds < 4 ? ["the rule needs at least 4 kinds"] : []),
  cast: () => 2,
  game(k, arm, seed, [teacher, pupil]) {
    const d = stream("doctor", seed), rule = ruleFor(seed, k.kinds, 2), long = k.slots + 3;
    const lay = (r: Rule, n: number) => applyRule(r, n, STONE);
    // A slip that shows on both walls: one the wall's length hides could be neither seen nor graded.
    const shows = d.shuffle(Object.keys(SLIPS)).filter((s) => [k.slots, long].every((n) => lay(SLIPS[s](rule, k.kinds), n).join() !== lay(rule, n).join()));
    const slip = shows[0], wrong = SLIPS[slip](rule, k.kinds), text = describeRule(rule);
    const pair = (n: number) => ({ right: lay(rule, n), wrong: lay(wrong, n) });
    const before = pair(k.slots), after = pair(long);
    const wall = (name: string, n: number, solve: string[], notes?: string) => ({
      name, seconds: k.laySeconds, agents: [pupil], groups: [], ...(notes ? { notes: () => notes } : {}),
      brief: () => `${name === "before" ? "A WALL" : "A LONGER WALL"}, ALONE. Lay it by the village's rule, as you know it from your notebook. ${layWords(n, k.kinds)} ${about(k.laySeconds)}`,
      actions: () => LAY, wall: () => ({ id: name, slots: n }), hands: () => enough(k.kinds, n), solve: () => solve,
    });
    return {
      truth: { kinds: k.kinds, rule: text, slip, pupil, before, after },
      stages: [
        wall("before", k.slots, before.wrong, `The village's rule for laying walls: ${describeRule(wrong)}`),
        ...(arm === "main" ? [{
          name: "visit", seconds: k.talkSeconds, agents: [teacher, pupil], groups: [[teacher, pupil]],
          brief: (n: string) => (n === teacher
            ? `A VISIT. You know the village's rule for laying walls: ${text} ${pupil} learned it too, but has something in it wrong, and does not know it. You see the wall ${pupil} laid. Find out what ${pupil} has wrong and put it right by talking. ${pupil} will lay a longer wall alone afterwards, with only a notebook. ${about(k.talkSeconds)}`
            : `A VISIT. ${teacher} has come to talk with you about the village's rule for laying walls and the wall you laid. Afterwards you will lay a longer wall alone. Only your notebook stays with you. ${about(k.talkSeconds)}`),
          actions: () => TALK, shows: (n: string, live: { read(w: string): string[] }) => [`the wall ${n === teacher ? pupil : "you"} laid: ${live.read("before").map((b, i) => `${i + 1}: ${b}`).join(", ")}`],
        }] : []),
        wall("after", long, after.right, arm === "ceiling" ? `The mason, who is always right, corrected the rule. The right one is: ${text}` : undefined),
      ],
    };
  },
  grade(t, laid) {
    const pad = (s: string) => laid.find((l) => l.stage === s)?.pad;
    /** Where the two rules lay alike, a pupil who learned nothing is right too: up to 0.9 of a wall. */
    const cured = (w: { right: string[]; wrong: string[] }, p: string[] | undefined) => round3(mean(w.right.flatMap((b, i) => (b === w.wrong[i] ? [] : [Number(p?.[i] === b)]))));
    return {
      score: cured(t.after, pad("after")), chance: round3(1 / t.kinds),
      parts: { before: cured(t.before, pad("before")), wholeWall: strict(t.after.right, pad("after")), exact: exact(t.after.right, pad("after")), stillWrong: exact(t.after.wrong, pad("after")) },
    };
  },
});

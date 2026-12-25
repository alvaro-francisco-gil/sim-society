/** A course (src/sim/course.ts) in the text twin: its steps as the run's phases, its pads and who is with whom. */
import type { ActionName } from "../agent/actions.js";
import { scoreTest } from "../judge/metrics.js";
import { WOOL } from "../world/minecraft/pad.js";
import { Point, TextBody, TextPad, TextWorld } from "../world/text/world.js";
import { CourseStep, LEARNING, Laid, PadSpec, SeededCourse, StepOf, courseBriefs, feedbackWords, groupsOf, lessonSeconds, padWords, points, practicePads, practiceSlots, shownPads, shows, teacherActs, testPad } from "./course.js";
import type { RunLog } from "./log.js";
import type { Phase } from "./run.js";
import { applyRule, padView } from "./teach.js";

/** How long before a lesson's end its recap is said: longer than the longest wait, so every learner has a turn after it. */
export const RECAP_SECONDS = 30;

export function coursePhases(c: SeededCourse, world: TextWorld, bodies: TextBody[], log: RunLog, center: Point): Phase[] {
  const b = courseBriefs(c);
  const everyone = [...c.learners, ...(c.teacher ? [c.teacher] : [])];
  const body = (n: string) => bodies.find((x) => x.name === n)!;
  /** Still in the world: a branch may have removed an agent (src/sim/branch.ts). */
  const here = (n: string) => !!world.body(n);
  const kinds = WOOL.slice(0, c.rule.kinds);
  const x0 = center.x + 10;
  /** Place i of the pads, one row south of the next; the pad a teacher shows on is place -1. */
  const newPad = (name: string, i: number, p: PadSpec) => new TextPad(name, { x: x0, z: center.z + c.spacing * (i + 1) }, p.slots, p.ground);
  const rightFor = (p: PadSpec) => applyRule(b.rule, p.slots, p.ground);
  /** Puts an agent at a pad with enough blocks to fill it. */
  const at = (n: string, pad: TextPad) => {
    const me = body(n);
    me.inventory = {};
    for (const k of kinds) me.give(k, pad.n);
    me.pos = pad.front;
    me.pads = [pad];
  };
  const seen = (pad: TextPad) => padView(pad.read(), c.countedPad);

  log.event({
    type: "world", course: "setup", level: c.rule.level, seed: c.rule.seed, slots: c.rule.slots, practiceSlots: practiceSlots(c), kinds: c.rule.kinds,
    rule: b.text, sequence: b.rule.sequence, ...(b.rule.end ? { end: b.rule.end } : {}), reverseOnSand: b.rule.reverseOnSand,
    learners: c.learners, ...(c.teacher ? { teacher: c.teacher } : {}), notebook: c.notebook, stakes: c.stakes, teacherAid: c.teacherAid, keepMemory: c.keepMemory, steps: c.steps,
  });

  /** Who is together: each group talks among itself; everyone else waits far off, alone, with empty hands. */
  const gather = (groups: string[][]) => {
    const now = new Map(groups.flatMap((g, i) => g.map((n) => [n, i] as const)));
    everyone.forEach((n, i) => {
      const placed = now.has(n);
      if (!placed) now.set(n, -1 - i);
      if (!here(n)) return;
      const me = body(n);
      me.inventory = {}; me.pads = []; me.worldStatus = undefined;
      if (!placed) me.pos = { x: center.x - 100 - 40 * i, z: center.z };
    });
    world.groups = now;
  };
  /** A group stands together, in a row south of a point. */
  const stand = (group: string[], p: Point) => group.filter(here).forEach((n, i) => { body(n).pos = { x: p.x + i - Math.floor(group.length / 2), z: p.z + 2 }; });

  const base = (s: CourseStep, name: string, seconds: number, agents: string[]) => ({
    name, seconds, agents, keepMemory: c.keepMemory && s.kind !== "rest", actions: (n: string): ActionName[] => b.actions(s, n),
  });

  const test = (s: StepOf<"test">, i: number): Phase => {
    const spec = testPad(c, s), pattern = rightFor(spec);
    const names = [...(s.who === "teacher" ? [] : c.learners), ...(s.who === "learners" ? [] : [c.teacher!])];
    const pads = new Map(names.map((n) => [n, newPad(`${s.name}-${n}`, everyone.indexOf(n), spec)]));
    return {
      ...base(s, s.name, s.seconds, names), logNotebooks: true,
      brief: (n) => b.test(i, n),
      before: async () => {
        gather(names.map((n) => [n]));
        for (const n of names.filter(here)) {
          const pad = pads.get(n)!;
          at(n, pad);
          body(n).worldStatus = () => [`your pad: ${seen(pad)}`];
        }
      },
      after: async () => {
        const scores: Record<string, number> = {};
        for (const n of names.filter(here)) {
          const pad = pads.get(n)!.read();
          log.event({ type: "world", course: "test", step: s.name, agent: n, ...(n === c.teacher ? { teacher: true } : {}), ...spec, pattern, pad });
          if (n !== c.teacher) scores[n] = scoreTest(pattern, pad).score;
        }
        const earned = points(c, scores);
        if (Object.keys(earned).length) log.event({ type: "world", course: "points", step: s.name, stakes: c.stakes, points: earned });
      },
    };
  };

  const lesson = (s: StepOf<"lesson">, i: number): Phase[] => {
    const acts = teacherActs(s), specs = shownPads(c, s), seconds = lessonSeconds(c, s);
    return (s.groups === "one" ? c.learners.map((n) => [n]) : [c.learners]).map((group): Phase => {
      const name = s.groups === "one" ? `${s.name}-${group[0]}` : s.name;
      const pads = specs.map((p, k) => newPad(`practice-${k + 1}`, -1, p));
      /** Which pad is being laid: the next one comes once this one is full, and the full one stays in sight. */
      let on = 0;
      pads.forEach((pad, k) => {
        if (k + 1 < pads.length) pad.onFull = () => {
          pad.onFull = undefined;
          on = k + 1;
          if (acts && here(c.teacher!)) at(c.teacher!, pads[on]);
          return "that pad is finished, and the next one is in front of you";
        };
      });
      const status = () => pads.slice(0, on + 1).map((p, k) => `the practice pad${pads.length > 1 ? ` (${padWords(specs[k])})` : ""}: ${p.describe()}`);
      /** The rule in the teacher's name, word for word, with no model: heard by the group as if said. */
      const tell = (what: string) => {
        for (const n of group.filter(here)) body(n).hear({ from: c.teacher!, text: b.text, t: world.now() });
        log.event({ type: "world", course: "said", step: s.name, as: c.teacher!, to: group, what, text: b.text });
      };
      return {
        ...base(s, name, seconds, [...group, ...(acts ? [c.teacher!] : [])]),
        brief: (n) => b.lesson(i, n, group),
        before: async () => {
          gather([[...group, ...(acts ? [c.teacher!] : [])]]);
          stand(group, pads[0].front);
          if (acts && here(c.teacher!)) { if (shows(s)) at(c.teacher!, pads[0]); else body(c.teacher!).pos = pads[0].front; }
          if (shows(s)) for (const n of [...group, c.teacher!].filter(here)) body(n).worldStatus = status;
        },
        cues: [...(s.mode === "script" ? [{ at: 0, run: () => tell("script") }] : []), ...(s.recap ? [{ at: Math.max(seconds / 2, seconds - RECAP_SECONDS), run: () => tell("recap") }] : [])],
        after: async () => { if (shows(s)) pads.forEach((p, k) => log.event({ type: "world", course: "shown", step: s.name, agent: c.teacher!, to: group, ...specs[k], pad: p.read() })); },
      };
    });
  };

  const practice = (s: StepOf<"practice">, i: number): Phase => {
    const specs = practicePads(c, s);
    /** Each learner's pad now, what it was told of its last one, and that one. */
    const now = new Map<string, { attempt: number; pad: TextPad; told: string; filled?: Laid }>();
    const report = (n: string, finished: boolean): Laid => {
      const { attempt, pad } = now.get(n)!, spec = specs[attempt % specs.length], laid = { spec, pattern: rightFor(spec), pad: pad.read() };
      log.event({ type: "world", course: "practice", step: s.name, agent: n, attempt: attempt + 1, ...spec, pattern: laid.pattern, pad: laid.pad, finished });
      return laid;
    };
    const fresh = (n: string, attempt: number, told = "", filled?: Laid) => {
      const pad = newPad(`${s.name}-${n}`, c.learners.indexOf(n), specs[attempt % specs.length]);
      now.set(n, { attempt, pad, told, filled });
      at(n, pad);
      pad.onFull = () => {
        const laid = report(n, true), k = c.learners.indexOf(n);
        // The next learner round who has filled a pad: whom a comment on another's pad is about.
        const other = [...c.learners.slice(k + 1), ...c.learners.slice(0, k)].find((m) => now.get(m)?.filled);
        fresh(n, attempt + 1, feedbackWords(s.feedback, laid, other === undefined ? undefined : { name: other, ...now.get(other)!.filled! }), laid);
        return "that pad is finished, and a fresh one is in front of you";
      };
    };
    const line = (n: string) => { const { attempt, pad } = now.get(n)!; return `pad (${padWords(specs[attempt % specs.length])}): ${seen(pad)}`; };
    return {
      ...base(s, s.name, s.seconds, [...c.learners, ...(s.teacher ? [c.teacher!] : [])]),
      brief: (n) => b.practice(i, n),
      before: async () => {
        gather(s.teacher ? [everyone] : c.learners.map((n) => [n]));
        for (const n of c.learners.filter(here)) {
          fresh(n, 0);
          body(n).worldStatus = () => [...(now.get(n)!.told ? [now.get(n)!.told] : []), `your ${line(n)}`];
        }
        if (s.teacher && here(c.teacher!)) {
          const me = body(c.teacher!);
          me.pos = { x: x0 - 3, z: center.z + (c.spacing * (c.learners.length + 1)) / 2 };
          me.worldStatus = () => c.learners.filter(here).map((n) => {
            const f = now.get(n)!.filled;
            return `${n}'s ${line(n)}${f ? `; ${n}'s last filled pad (${padWords(f.spec)}): ${padView(f.pad, false)}` : ""}`;
          });
        }
      },
      after: async () => { for (const n of c.learners.filter(here)) if (now.get(n)!.pad.slots.some((x) => x !== "empty")) report(n, false); },
    };
  };

  const peers = (s: StepOf<"peers">, i: number): Phase => {
    const groups = groupsOf(c.learners, s.size);
    return {
      ...base(s, s.name, s.seconds, c.learners),
      brief: (n) => b.peers(i, n, groups.find((g) => g.includes(n))!.filter(here)),
      ...(s.opening === "parts" ? { round: { groups, question: b.opening } } : {}),
      before: async () => {
        gather(groups);
        groups.forEach((g, k) => stand(g, { x: x0, z: center.z + 40 * k }));
        log.event({ type: "world", course: "groups", step: s.name, groups });
      },
    };
  };

  const read = (s: StepOf<"read">, i: number): Phase => ({
    ...base(s, s.name, s.seconds, s.who ?? c.learners),
    brief: (n) => b.read(i, n),
    ...(s.keep ? { notes: (n: string) => b.kept(i, n) } : {}),
    before: async () => {
      gather([]);
      log.event({ type: "world", course: "given", step: s.name, parts: Object.fromEntries((s.who ?? c.learners).map((n) => [n, b.given(i, n).parts])), ...(s.rule === "wrong" ? { wrong: true } : {}) });
    },
  });

  return c.steps.flatMap((s, i): Phase[] => {
    const phases = s.kind === "test" ? [test(s, i)] : s.kind === "lesson" ? lesson(s, i) : s.kind === "practice" ? [practice(s, i)]
      : s.kind === "peers" ? [peers(s, i)] : s.kind === "read" ? [read(s, i)]
      : [{ ...base(s, s.name, s.seconds, everyone), idle: true, before: async () => gather([]) }];
    if (c.notebook === "summary" && LEARNING.includes(s.kind)) phases.at(-1)!.writeUp = { agents: c.learners, question: b.summary, maxChars: c.summaryChars };
    return phases;
  });
}

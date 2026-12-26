/**
 * The exam: a measure of individual learning for a run with a timetable (docs/exam.md). A rule of teach-skill@2's family
 * (src/sim/teach.ts), invented, so no model knows it from Minecraft, is told to its holders alone, in the brief of the
 * periods it is taught in; whatever a student knows of it came through someone. Every student is tested alone at its own
 * pad before the first day and after the last (and after each day, if asked), as teach-skill tests: the same brief,
 * actions and grading, nothing else on screen, the notebook readable. An exam leaves no trace in the campus's day: each
 * student gets back its place, its things and its recent steps. People in the run who have the tested role take it too, each
 * on their own pad (src/sim/people.ts holds them to it). Graded by src/analysis/exam.ts, not by the judge.
 */
import { z } from "zod";
import { WOOL } from "../world/minecraft/pad.js";
import { PARTS, type Part, dealParts, groupsOf, splitParts } from "./course.js";
import type { Days } from "./days.js";
import type { Institution, LogFn } from "./institution.js";
import { TOUR_STOP_SECONDS, listed, tourStops } from "./presentation.js";
import type { Phase } from "./run.js";
import { SEALED_FROM, Skill, Teach, briefs, skillFor } from "./teach.js";

export const Exam = z.object({
  /** The rule, of teach-skill@2's family: its seed (dev seeds only), its difficulty, the pad's slots, the kinds of block. */
  seed: z.number().int().min(0),
  level: z.number().int().min(1).max(3).default(2),
  slots: z.number().int().min(3).max(16).default(9),
  kinds: z.number().int().min(2).max(WOOL.length).default(4),
  /** Who is told the rule: roles, or agents by name; [] for nobody. */
  holders: z.array(z.string()).default(["teacher"]),
  /** What the students are given to read in the periods in `teach`, in their brief. whole: the rule; parts: its parts, dealt
   *  among a team's members (without a project, among groups of three), so that only a team together holds it. */
  written: z.enum(["none", "whole", "parts"]).default("none"),
  /** The timetable's periods whose brief tells the holders the rule; none: nobody is ever told it (a control). */
  teach: z.array(z.string()).default(["class"]),
  /** script: the holders are asked to say the rule word for word first, before anything else the period is for. */
  teacherAid: z.enum(["none", "script"]).default("none"),
  /** notes: in the periods in `teach` the students are asked to write the rule itself in their notebook, the one thing they keep for the exam;
   *  notes-once-heard: the same, and until it has been said to them they are to write nothing about it and never guess. */
  studentAid: z.enum(["none", "notes", "notes-once-heard"]).default("none"),
  /** The holders are not told the exam pad's length and ground, so they cannot dictate it. */
  unannounced: z.boolean().default(false),
  /** The role tested. */
  role: z.string().default("student"),
  /** When: before the first day (and before a presentation day), after the last, and as each day ends, before its night. */
  before: z.boolean().default(true),
  after: z.boolean().default(true),
  eachDay: z.boolean().default(false),
  /** How long one exam lasts. */
  seconds: z.number().int().min(10).default(60),
  /** Whose rule it is, as agents are told: "the campus's rule". */
  place: z.string().regex(/^[a-z ]+$/).default("campus"),
  /** Keep the recent steps in sight during an exam; by default only the notebook is. */
  keepMemory: z.boolean().default(false),
  /** As teach-skill's options: the pad shown with its empty slots counted; the whole pad laid in one action. */
  countedPad: z.boolean().default(true),
  placePattern: z.boolean().default(false),
  /** Blocks between pads. */
  spacing: z.number().int().min(20).default(20),
});
export type Exam = z.infer<typeof Exam>;

/** The most turns one exam gives a student: they are not taken from the run's stepsPerAgent, so a student who used up its
 *  turns on the campus is still tested. */
export const EXAM_STEPS = 200;
/** How late an action may end past its phase, in seconds: counted for every phase, so the last exam keeps its whole time. */
export const LATE_SECONDS = 1;

const examCount = (e: Exam, days: number) => Number(e.before) + Number(e.after) + (e.eachDay ? days - 1 + Number(!e.after) : 0);

/** What an exam needs from the rest of its scenario. */
export function examProblems(e: Exam, s: { agents: string[]; institution?: Institution; days?: Days; budgetSeconds: number }): string[] {
  const tt = s.institution?.timetable ?? [];
  if (!s.institution || !tt.length) return ["an exam needs an institution with a timetable: its periods are when the rule is taught (for a lesson alone, use teach)"];
  const out: string[] = [], r = s.institution.roles;
  if (e.seed >= SEALED_FROM) out.push(`seed ${e.seed} is a sealed skill (${SEALED_FROM} and up): exams use dev seeds only`);
  if (e.level >= 2 && e.kinds < 4) out.push("level 2 or more needs at least 4 kinds");
  if (s.institution.repeat) out.push("a timetable that repeats has no last day to test after: use days");
  if (!examCount(e, s.days?.count ?? 1)) out.push("no exam is held: set before, after or eachDay");
  for (const p of e.teach) if (!tt.some((x) => x.name === p)) out.push(`the rule is taught in period ${p}, which is not in the timetable`);
  if (!r.trait) {
    const roles = new Set([r.default, ...Object.values(r.assigned), ...(r.chosen?.options ?? [])]);
    for (const h of e.holders) if (!s.agents.includes(h) && !roles.has(h)) out.push(`${h}, who holds the rule, is neither an agent nor a role`);
    if (!roles.has(e.role)) out.push(`the exam tests role ${e.role}, which nobody has`);
  }
  if (e.written !== "none" && !e.teach.length) out.push("the students read the rule in the periods in teach, and there are none");
  if (e.written === "parts" && e.level < 2) out.push("a rule of level 1 has one part: it can not be dealt out");
  const days = s.days?.count ?? 1, stops = s.days?.presentation ? tourStops(tt).length : 0, exams = examCount(e, days);
  const base = days * tt.reduce((n, p) => n + p.seconds, 0) + stops * TOUR_STOP_SECONDS;
  const late = (days * tt.length + stops + exams) * LATE_SECONDS;
  const need = Math.ceil(base + exams * e.seconds + late);
  if (need > s.budgetSeconds) out.push(`with ${exams} exam${exams === 1 ? "" : "s"} of ${e.seconds} s the run needs a budget of ${need} s (${base} s of days, ${exams * e.seconds} s of exams, ${late} s for actions that end late), not ${s.budgetSeconds} s`);
  return out;
}

/** The exam as a teach-skill task: the same rule, test brief and test actions. */
function asTeach(e: Exam, students: string[], teacher: string, teachSeconds: number): Teach {
  return Teach.parse({
    version: 2, level: e.level, seed: e.seed, slots: e.slots, practiceSlots: e.slots - 1, kinds: e.kinds, condition: "dialogue",
    teacher, students, testSeconds: e.seconds, teachSeconds: Math.max(5, Math.round(teachSeconds)), countedPad: e.countedPad, placePattern: e.placePattern, spacing: e.spacing,
  });
}
export const examSkill = (e: Exam): Skill => skillFor(asTeach(e, ["student"], "teacher", 5));

/** The world's part of an exam: a pad for each student, out of sight and earshot of everyone. */
export interface ExamRoom {
  /** Puts each at its own empty pad with the blocks to lay, and keeps what it held and where it stood. Returns who was left out: people who are offline. */
  seat(names: readonly string[]): readonly string[] | Promise<readonly string[]>;
  /** What one's pad shows; undefined for one who has left the world, or was not there to be seated. */
  read(name: string): string[] | undefined;
  /** Puts each back where it stood, with what it held. */
  leave(names: readonly string[]): void | Promise<void>;
}

/** The exams while a run lasts: who holds the rule, who is tested, the phases, and what each is told. */
export class ExamRules {
  readonly skill: Skill;
  private holders: string[] = [];
  private takers: string[] = [];
  /** What each student is given to read: which parts of the rule, and with whom the rest was dealt. */
  private given = new Map<string, { parts: Part[]; text: string; mates: string[] }>();
  /** Tested, but not here as the exam on now began. */
  private leftOut: readonly string[] = [];

  constructor(readonly e: Exam, private room: ExamRoom, private log: LogFn) { this.skill = examSkill(e); }

  /** Every role is set: who holds the rule and who is tested, logged with what the pads are graded against. */
  begin(names: readonly string[], roleOf: (name: string) => string, teams: readonly (readonly string[])[] = []): void {
    const e = this.e, rule = this.skill.rule!;
    this.holders = names.filter((n) => e.holders.includes(n) || e.holders.includes(roleOf(n)));
    this.takers = names.filter((n) => roleOf(n) === e.role);
    if (e.written !== "none") {
      const parts = e.written === "parts" ? splitParts(rule) : [this.skill.text];
      for (const g of teams.length ? teams.map((t) => t.filter((n) => this.takers.includes(n))) : groupsOf(this.takers, 3)) for (const [n, mine] of dealParts(g, Math.max(1, g.length), parts.length))
        this.given.set(n, { parts: e.written === "parts" ? mine.map((p) => PARTS[p]) : PARTS.slice(0, splitParts(rule).length), text: mine.map((p) => parts[p]).join(" "), mates: g.filter((x) => x !== n) });
    }
    this.log({
      type: "world", exam: "setup", level: e.level, seed: e.seed, slots: e.slots, kinds: e.kinds, blocks: WOOL.slice(0, e.kinds), rule: this.skill.text,
      sequence: rule.sequence, ...(rule.end ? { end: rule.end } : {}), testGround: this.skill.testGround, pattern: this.skill.pattern,
      holders: this.holders, teach: e.teach, teacherAid: e.teacherAid, studentAid: e.studentAid, unannounced: e.unannounced, students: this.takers,
      ...(this.given.size ? { written: e.written, given: Object.fromEntries([...this.given].map(([n, g]) => [n, g.parts])) } : {}),
    });
  }

  /** The run's phases with the exams among them. */
  phases(base: readonly Phase[]): Phase[] {
    const e = this.e, nights = base.filter((p) => p.night?.day).length;
    const out = e.before ? [this.exam("before")] : [];
    for (const p of base) {
      if (e.eachDay && p.night?.day) out.push(this.exam(`day-${p.night.day}`));
      out.push(p);
    }
    if (e.after) out.push(this.exam("after", true)); else if (e.eachDay) out.push(this.exam(`day-${nights + 1}`, true));
    return out;
  }

  private exam(which: string, last = false): Phase {
    const rules = this, b = briefs(asTeach(this.e, ["student"], "teacher", 5), this.skill);
    return {
      name: `exam-${which}`, seconds: this.e.seconds, exam: true, ...(last ? { always: true as const } : {}), keepMemory: this.e.keepMemory,
      // Read as the phase starts: phases are made before roles are set.
      get agents() { return rules.takers; },
      brief: () => this.local(which === "before" ? b.pre : b.post),
      actions: () => b.actions.test,
      // Logged for the people in the run, who are told and held to it from here to "ends" (src/sim/people.ts).
      before: async () => { this.leftOut = []; this.log({ type: "world", exam: "begins", which, seconds: this.e.seconds, students: this.takers }); this.leftOut = await this.room.seat(this.takers); },
      after: async () => {
        for (const n of this.takers) { const pad = this.room.read(n); this.log(pad ? { type: "world", exam: "pad", which, agent: n, pad } : { type: "world", exam: "absent", which, agent: n }); }
        await this.room.leave(this.takers);
        this.log({ type: "world", exam: "ends", which });
      },
    };
  }

  /** What a person at their pad is told: the students' brief, in the words of someone with a mouse; undefined for one not tested, or left out. */
  personTest(name: string, which: string): string | undefined {
    if (!this.takers.includes(name) || this.leftOut.includes(name)) return undefined;
    return `Exam, alone: lay the ${this.e.place}'s pattern of wool on your pad, one block in each of its ${this.e.slots} slots. Slot 1 is the one on your left; the wool is in your inventory, and a block you break can be laid again. ${which === "before" ? "Nobody has taught you the rule yet: do your best." : "Nobody can help you now."} You have about ${this.e.seconds} seconds; then you are back where you were, with your things.`;
  }

  /** `brief`, for a person, who has no notebook. */
  personBrief(name: string, period: { name: string; seconds: number } | undefined): string | undefined {
    return this.brief(name, period)?.replace(/without help: only your notebook stays with you\..*$/, "without help.");
  }

  private local = (text: string) => text.replaceAll("village", this.e.place);

  /** The rule or the part of it a student is given to read now, and later whose the parts were, never what they say. */
  private reading(name: string, now: boolean): string {
    const g = this.given.get(name), rule = `the ${this.e.place}'s rule for laying wool on a pad`;
    if (!g) return "";
    const whole = g.parts.length === splitParts(this.skill.rule!).length, mates = listed(g.mates);
    if (now) return `Here is ${whole ? "" : "a part of "}${rule}, in writing: ${g.text} ${whole ? "" : `The rest was given to your team: ${mates}. `}You will not have this text afterwards. `;
    return whole ? "" : `You and ${mates} were each given a part of ${rule} in ${listed(this.e.teach)}. `;
  }

  /** What one is told of the rule and the exam as a period starts. Only a holder, in a period it is taught in, is told the rule. */
  brief(name: string, period: { name: string; seconds: number } | undefined): string | undefined {
    if (!period) return undefined;
    const now = this.e.teach.includes(period.name), holds = this.holders.includes(name), others = this.takers.filter((n) => n !== name);
    if (now && holds && others.length) return this.local(briefs(asTeach(this.e, others, name, period.seconds), this.skill, { script: this.e.teacherAid === "script", unannounced: this.e.unannounced }).teacher);
    if (!this.takers.includes(name)) return undefined;
    const rule = `the ${this.e.place}'s rule for laying wool on a pad`, who = listed(this.holders.filter((n) => n !== name));
    const when = this.e.eachDay ? "At the end of each day" : this.e.after ? "At the end of the last day" : undefined;
    const read = this.reading(name, now);
    const know = !who || !this.e.teach.length || holds ? "" : now
      ? `${who} know${this.holders.length > 1 ? "" : "s"} ${rule} and can teach it to you now. `
      : `${who} teach${this.holders.length > 1 ? "" : "es"} ${rule} in ${listed(this.e.teach)}. `;
    const early = this.e.studentAid === "notes-once-heard" ? " Until somebody has said to you which block goes in which slot, write nothing about the rule: wait and listen, and never guess it." : "";
    const aid = now && this.e.studentAid !== "none" ? ` When you learn the rule, write the rule itself in your notebook, word for word: a note that you were told it will not help you.${early}` : "";
    return `${read}${know}${when ? `${when} you are tested alone on ${rule}, without help: only your notebook stays with you.` : ""}${aid}`.trim() || undefined;
  }
}

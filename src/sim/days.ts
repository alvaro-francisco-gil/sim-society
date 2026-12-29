/**
 * Days and nights. A scenario with `days` runs as days of `dayMinutes` each, with a night between
 * them: the world announces it, each agent may rewrite its notebook (a bounded reflection, after
 * Generative Agents), and its recent steps are forgotten, so what it wrote down is what it keeps.
 * With `wipeNotebooks` the notebooks are emptied at night instead: the control for what the
 * notebook carries.
 *
 * In a teach-skill scenario the protocol's own phases stay and the night falls after the lesson:
 * day 1 is the pre-test and the lesson, day 2 the post-test, so what was learned must survive a
 * night. That needs `count: 2`, and `dayMinutes` is not used.
 *
 * With an institution's timetable a day is the timetable once (src/sim/institution.ts,
 * timetablePhases), so its periods must fill `dayMinutes` exactly. With `homes`, each agent (or
 * person) is moved into its home room's entry cell as the run starts and as each night falls.
 */
import { z } from "zod";
import type { Phase } from "./run.js";
import { TOUR_STOP_SECONDS } from "./presentation.js";

export const Days = z.object({
  count: z.number().int().min(1).max(30),
  dayMinutes: z.number().min(0.25).default(3),
  /** At night each agent rewrites its notebook, in at most reflectionChars. */
  reflection: z.boolean().default(true),
  reflectionChars: z.number().int().min(100).max(3000).default(800),
  /** How many times over it rewrites it, a model call each: the same thinking as a night of sleep has (src/agent/sleep.ts), as its control. */
  reflectionPasses: z.number().int().min(1).max(8).default(1),
  /** Empty every notebook at night (after any reflection): a control. */
  wipeNotebooks: z.boolean().default(false),
  /** Keep the recent steps across a night; by default only the notebook carries over. */
  keepMemory: z.boolean().default(false),
  /** Each agent's or person's home: a named room of the scenario's schematic buildings (`"Ana": "dorm-1"`). */
  homes: z.record(z.string(), z.string()).default({}),
  /** A day 0 before the first: the lead role leads everyone through the timetable's rooms, then a night (src/sim/presentation.ts). */
  presentation: z.boolean().default(false),
});
export type Days = z.infer<typeof Days>;

/** What a scenario's days need from the rest of it. */
export function daysProblems(d: Days, o: {
  teach: boolean; commons: boolean; budgetSeconds: number;
  /** The scenario's timetable: the length of its periods together, and whether it repeats. */
  timetable?: { seconds: number; repeat: boolean; rooms: number };
  /** Agents and people in the run, and the named rooms of its schematic buildings (read only when there are homes). */
  names: string[]; rooms: () => string[];
}): string[] {
  const out: string[] = [];
  if (o.commons) out.push("days and a grove's seasons are not combined yet");
  if (o.timetable?.repeat) out.push("a timetable with days runs once a day: it does not repeat");
  if (o.timetable && o.timetable.seconds !== d.dayMinutes * 60)
    out.push(`a day is the timetable once: its periods last ${o.timetable.seconds} s, so dayMinutes is ${o.timetable.seconds / 60}, not ${d.dayMinutes}`);
  for (const [who, room] of Object.entries(d.homes)) {
    if (!o.names.includes(who)) out.push(`home given to ${who}, who is neither an agent nor a person in the run`);
    if (!o.rooms().includes(room)) out.push(`${who}'s home ${room} is not a named room of the scenario's schematic buildings`);
  }
  if (o.teach && d.count !== 2) out.push("a teach-skill scenario with days has 2: the pre-test and lesson, a night, the post-test");
  const tour = d.presentation ? (o.timetable?.rooms ?? 0) * TOUR_STOP_SECONDS : 0;
  if (d.presentation && !o.timetable?.rooms) out.push("a presentation day tours the rooms the timetable is held in: it needs periods with a room");
  if (!o.teach && d.count * d.dayMinutes * 60 + tour > o.budgetSeconds)
    out.push(`${d.count} days of ${d.dayMinutes} minutes${tour ? ` and a presentation day of ${tour} s` : ""} need a budget of ${d.count * d.dayMinutes * 60 + tour} s`);
  return out;
}

/** The night after day `day` of `of`. */
export function night(day: number, of: number): Phase {
  return { name: `night-${day}`, seconds: 0, agents: [], night: { day, of } };
}

/** A scenario's phases with its days: plain days for a scenario without phases, a night after
 *  the lesson for teach-skill. Without days, the phases as they were. */
export function withDays(d: Days | undefined, base: Phase[] | undefined, agents: string[]): Phase[] | undefined {
  if (!d) return base;
  if (base) {
    const i = base.findIndex((p) => p.name === "lesson");
    if (i < 0 || i === base.length - 1) throw new Error("days in a scenario with phases need a lesson, and a phase after it, to put the night between");
    return [
      { ...base[0], opening: "Day 1 of 2 begins." }, ...base.slice(1, i + 1),
      night(1, 2),
      { ...base[i + 1], opening: "Day 2 of 2 begins." }, ...base.slice(i + 2),
    ];
  }
  const out: Phase[] = [];
  for (let day = 1; day <= d.count; day++) {
    out.push({ name: `day-${day}`, seconds: d.dayMinutes * 60, agents, keepMemory: day > 1 ? d.keepMemory : true, opening: `Day ${day} of ${d.count} begins.` });
    if (day < d.count) out.push(night(day, d.count));
  }
  return out;
}

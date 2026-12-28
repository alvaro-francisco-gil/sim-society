/**
 * A story: what a video says and shows, as the director writes it (docs/videos.md). It holds no result of its own:
 * numbers are named facts, each a jq query over the saved grid or its runs' logs, written `{name}` in the text;
 * words and pads are pointers into a run's log. evidence.ts looks them all up and refuses what is not there.
 */
import { z } from "zod";

export const FPS = 30, WIDTH = 1920, HEIGHT = 1080;

const text = z.string().min(1);
/** A sentence of narration, also its caption. Something on screen changes with each one. */
const say = z.array(text.max(230)).min(1);

export const factSchema = z.strictObject({
  jq: text,
  /** Read the logs of these cells' runs (one stream of events, `inputs`), instead of the saved grid. */
  cells: z.array(z.int().min(0)).min(1).optional(),
});

/** What a moment is evidence of. A single case is never shown without saying which. */
export const STANDS_FOR = ["typical", "exception", "anecdote"] as const;
const moment = { run: text, agent: text, standsFor: z.enum(STANDS_FOR), why: text };

export const showSchema = z.union([
  z.strictObject({ tries: z.array(z.int().min(1)).min(1) }),
  z.strictObject({ test: text }),
  z.strictObject({ thought: z.int().min(0) }),
]);

const MAX_FOOTAGE = 40;

export const sceneSchema = z.discriminatedUnion("kind", [
  /** Big words, one line a sentence. */
  z.strictObject({ kind: z.literal("claim"), say, lines: z.array(text.max(90)) }),
  /** A page of someone's notebook, by the time it was written; two pages are set side by side and compared. */
  z.strictObject({ kind: z.literal("note"), say, ...moment, notes: z.array(z.int().min(0)).min(1).max(2), labels: z.array(text.max(40)).max(2) }),
  /** One learner at work: tries, the test or a thought, one entry a sentence. */
  z.strictObject({ kind: z.literal("learner"), say, ...moment, title: text.max(70), show: z.array(showSchema) }),
  /** The game itself: a stretch, in seconds, of a film `pnpm film` made of a recorded run (SIM_HOME/film/takes/<take>.mp4). It goes on after the last sentence, so what they say is heard. */
  z.strictObject({ kind: z.literal("footage"), say, run: text, standsFor: z.enum(STANDS_FOR), why: text, take: z.string().regex(/^[\w.-]+$/), from: z.number().min(0), to: z.number().positive() }),
  /** Every learner of the grid, one square each, coloured by the first class whose jq test is true of them. */
  z.strictObject({
    kind: z.literal("wall"), say, title: text.max(80),
    groups: z.array(z.strictObject({ label: text.max(50), cells: z.array(z.int().min(0)).min(1) })).min(1).max(4),
    classes: z.array(z.strictObject({ label: text.max(40), test: text, tone: z.enum(["good", "bad", "other"]) })).min(2).max(4),
  }),
  /** A short list, one point a sentence. */
  z.strictObject({ kind: z.literal("points"), say, title: text.max(60), points: z.array(text.max(120)) }),
]);

export const storySchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/), title: text.max(70), question: text, date: z.iso.date(),
  /** "test" until an experiment record exists for it (AGENTS.md, "Hard stops"). */
  status: z.enum(["test", "experiment"]), record: text.optional(),
  model: text, grid: text, facts: z.record(z.string().regex(/^[a-z][a-zA-Z0-9]*$/), factSchema),
  scenes: z.array(sceneSchema).min(3),
}).superRefine((s, ctx) => {
  if (s.status === "experiment" && !s.record) ctx.addIssue({ code: "custom", message: "an experiment's video names its record" });
  s.scenes.forEach((c, i) => {
    const n = c.kind === "claim" ? c.lines.length : c.kind === "learner" ? c.show.length : c.kind === "points" ? c.points.length : undefined;
    if (n !== undefined && n !== c.say.length) ctx.addIssue({ code: "custom", path: ["scenes", i], message: `${c.say.length} sentences but ${n} things to show: one each` });
    if (c.kind === "footage" && !(c.to - c.from >= 3 && c.to - c.from <= MAX_FOOTAGE)) ctx.addIssue({ code: "custom", path: ["scenes", i], message: `footage lasts 3 to ${MAX_FOOTAGE} s` });
    if (c.kind === "note" && c.labels.length !== c.notes.length) ctx.addIssue({ code: "custom", path: ["scenes", i], message: "one label per note" });
  });
  const kinds = s.scenes.flatMap((c) => ("standsFor" in c ? [c.standsFor] : []));
  if (!kinds.includes("typical")) ctx.addIssue({ code: "custom", message: "no typical moment: show what usually happened" });
  if (!kinds.includes("exception")) ctx.addIssue({ code: "custom", message: "no exception: show a case that went against the result" });
});

export type Story = z.infer<typeof storySchema>;
export type Scene = Story["scenes"][number];
export type StandsFor = (typeof STANDS_FOR)[number];
export type Tone = "good" | "bad" | "other";

/** What the film draws: the story with every pointer looked up, and when each sentence starts and ends, in frames. */
export interface Pads { label: string; right: string[]; laid: string[] }
export type Shown = { pads: Pads[] } | { thought: string };
interface Common { say: string[]; source?: string; standsFor?: StandsFor; why?: string; agent?: string; /** The model that run used, when a scene shows one run. */ model?: string }
export type FilmScene = Common & (
  | { kind: "claim"; lines: string[] }
  | { kind: "note"; notes: { label: string; text: string }[]; same?: boolean }
  | { kind: "learner"; title: string; show: Shown[] }
  | { kind: "footage"; /** The film, then the clip cut from it. */ clip: string; start: number; seconds: number }
  | { kind: "wall"; title: string; groups: { label: string; learners: number[] }[]; classes: { label: string; tone: Tone; n: number }[] }
  | { kind: "points"; title: string; points: string[] }
);
export interface Beat { from: number; to: number; audio: string }
export interface Film { id: string; title: string; status: Story["status"]; model: string; scenes: (FilmScene & { from: number; frames: number; beats: Beat[] })[]; frames: number }

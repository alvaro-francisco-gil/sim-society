import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { StoryError, check, fill, modelName } from "../src/evidence.js";
import { type Measured, faults } from "../src/review.js";
import { tabs } from "../src/render.js";
import { type Story, storySchema } from "../src/story.js";
import { timeline } from "../src/timeline.js";

const RUN = "r1", pad = { right: ["red_wool", "blue_wool"], laid: ["blue_wool", "blue_wool"] };

function home(o: { error?: string } = {}): string {
  const h = mkdtempSync(join(tmpdir(), "video-")), dir = join(h, "runs", RUN);
  mkdirSync(dir, { recursive: true }); mkdirSync(join(h, "probes"));
  writeFileSync(join(dir, "manifest.json"), JSON.stringify({ backend: "openai:Qwen/Qwen3-8B-AWQ" }));
  writeFileSync(join(dir, "events.jsonl"), [
    { t: 0, type: "note", agent: "Ana", text: "first" }, { t: 9, type: "note", agent: "Ana", text: "first" },
    { t: 1, type: "world", course: "practice", agent: "Ana", attempt: 1, pattern: pad.right, pad: pad.laid },
    { t: 5, type: "action", agent: "Ana", thought: "maybe blue", action: { action: "wait" } },
    { t: 8, type: "world", course: "test", step: "post", agent: "Ana", pattern: pad.right, pad: pad.right },
  ].map((e) => JSON.stringify(e)).join("\n") + "\n");
  const learners = [{ exact: true }, { exact: false }];
  writeFileSync(join(h, "probes", "g.json"), JSON.stringify({ results: [{ runs: [{ dir, ...o, course: { tests: [{ learners }] } }] }] }));
  return h;
}

const moment = { run: RUN, agent: "Ana", why: "as most did" };
const story = (over: Record<string, unknown> = {}): Story => storySchema.parse({
  id: "s", title: "T", question: "Q?", date: "2026-12-27", status: "test", model: "m", grid: "g.json",
  facts: { n: { jq: "[.results[].runs[].course.tests[].learners[]] | length" }, notes: { jq: "[inputs | select(.type == \"note\")] | length", cells: [0] } },
  scenes: [
    { kind: "learner", ...moment, standsFor: "typical", title: "Work", say: ["a", "b", "c"], show: [{ tries: [1] }, { thought: 5 }, { test: "post" }] },
    { kind: "note", ...moment, standsFor: "exception", say: ["{n:word} learners, {notes} notes"], notes: [0, 9], labels: ["before", "after"] },
    { kind: "wall", title: "All", say: ["everyone"], groups: [{ label: "g", cells: [0] }], classes: [{ label: "right", test: ".exact", tone: "good" }, { label: "wrong", test: "true", tone: "bad" }] },
  ], ...over,
});
const problems = (s: Story, h = home()): string[] => { try { check(s, h); return []; } catch (e) { return (e as StoryError).problems; } };

describe("evidence", () => {
  it("looks up numbers, words and pads in the logs", () => {
    const { scenes, evidence } = check(story(), home());
    expect(scenes[0]).toMatchObject({ model: "Qwen3-8B", show: [{ pads: [{ label: "Try 1", ...pad }] }, { thought: "maybe blue" }, { pads: [{ label: "The test", laid: pad.right }] }] });
    expect(scenes[1]).toMatchObject({ say: ["two learners, 2 notes"], same: true, notes: [{ text: "first" }, { text: "first" }] });
    expect(scenes[2]).toMatchObject({ groups: [{ learners: [0, 1] }], classes: [{ n: 1 }, { n: 1 }] });
    expect(evidence).toMatchObject({ facts: { n: { value: 2 } }, runs: [RUN] });
  });
  it("refuses numbers typed by hand, in digits or words, and unknown facts", () => {
    for (const t of ["94 of them", "nearly half", "{nope} left"]) { const p: string[] = []; fill(t, { n: 2 }, p); expect(p, t).toHaveLength(1); }
  });
  it("refuses a moment that is not in the log", () => {
    const s = story();
    (s.scenes[0] as { show: unknown[] }).show[1] = { thought: 6 };
    expect(problems(s)).toEqual([expect.stringContaining("thought at 6")]);
  });
  it("refuses an unfinished grid, and a run from elsewhere that is not called an anecdote", () => {
    expect(problems(story(), home({ error: "pending" }))).toEqual([expect.stringContaining("not finished")]);
    const h = home(); writeFileSync(join(h, "probes", "g.json"), JSON.stringify({ results: [{ runs: [{ dir: join(h, "runs", "other"), course: { tests: [{ learners: [{ exact: true }] }] } }] }] }));
    expect(problems(story({ facts: { n: { jq: "1" }, notes: { jq: "1" } } }), h)).toContainEqual(expect.stringContaining("call it an anecdote"));
  });
  it("never reads outside SIM_HOME", () => { expect(problems(story({ grid: "../../g.json" }))).toEqual([expect.stringContaining("outside")]); });
  it("names a run's model from its manifest", () => { expect(modelName("claude-cli:haiku")).toBe("Claude Haiku"); });
});

describe("footage", () => {
  const scene = { kind: "footage" as const, run: RUN, standsFor: "typical" as const, why: "as most did", say: ["watch"], take: "t", from: 2, to: 12 };
  const withFootage = (over = {}) => { const s = story(); return story({ scenes: [...s.scenes, { ...scene, ...over }] }); };
  const filmed = (made: object) => { const h = home(), d = join(h, "film", "takes"); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "t.mp4"), ""); writeFileSync(join(d, "t.json"), JSON.stringify(made)); return h; };
  it("is a stretch of a film of the very run it names", () => {
    expect(check(withFootage(), filmed({ run: RUN, seconds: 20 })).scenes[3]).toMatchObject({ kind: "footage", start: 2, seconds: 10 });
    expect(problems(withFootage())).toEqual([expect.stringContaining("no film t")]);
    expect(problems(withFootage(), filmed({ run: "r2", seconds: 20 }))).toEqual([expect.stringContaining("not of r1")]);
    expect(problems(withFootage(), filmed({ run: RUN, seconds: 9 }))).toEqual([expect.stringContaining("lasts 9.0 s")]);
    expect(() => withFootage({ to: 90 })).toThrow(/3 to 40/);
  });
  it("plays to its end after the last sentence", () => {
    const { scenes } = check(withFootage(), filmed({ run: RUN, seconds: 20 })), film = timeline({ id: "s", title: "T", status: "test", model: "m" }, scenes.slice(3), [{ audio: "a", seconds: 2 }]);
    expect(film.frames).toBe(300);
  });
});

describe("a story", () => {
  it("shows a typical case and an exception, and one thing a sentence", () => {
    const s = story();
    expect(storySchema.safeParse({ ...s, scenes: [s.scenes[0], s.scenes[2], s.scenes[2]] }).success).toBe(false);
    expect(storySchema.safeParse({ ...s, scenes: [{ ...s.scenes[0], say: ["a"] }, s.scenes[1], s.scenes[2]] }).success).toBe(false);
  });
  it("lasts as long as it is spoken", () => {
    const { scenes } = check(story(), home()), film = timeline({ id: "s", title: "T", status: "test", model: "m" }, scenes, scenes.flatMap((s) => s.say).map((_, i) => ({ audio: `${i}.wav`, seconds: 2 })));
    expect(film.scenes[0].beats.map((b) => b.from)).toEqual([12, 84, 156]);
    expect(film.scenes[1].from).toBe(film.scenes[0].frames);
    expect(film.frames).toBe(film.scenes.reduce((n, s) => n + s.frames, 0));
  });
});

describe("review", () => {
  const ok: Measured = { name: "caption", x: 100, y: 900, w: 500, h: 60, font: 42, clipped: false };
  it("finds text that is cut, off screen, tiny or covered", () => {
    expect(faults(1, [ok])).toEqual([]);
    expect(faults(1, [])).toHaveLength(1);
    expect(faults(1, [ok, { ...ok, name: "note" }])).toEqual([expect.stringContaining("overlaps")]);
    expect(faults(1, [{ ...ok, x: 1700, font: 12, clipped: true }])).toHaveLength(3);
  });
  it("draws in fewer tabs when memory is short", () => { expect(tabs(1e9, 16)).toBe(1); expect(tabs(64e9, 16)).toBe(8); });
});

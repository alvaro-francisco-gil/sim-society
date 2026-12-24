import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { arrivals, byRoom, campusScore, groundsLines, hitLines, questLines, turnLines } from "../src/sim/arrivals.js";
import type { RunEvent } from "../src/sim/log.js";

const manifest = {
  scenario: {
    agents: [{ name: "Ana" }, { name: "Bruno" }],
    institution: { timetable: [{ name: "class", room: "classroom-1" }, { name: "study", room: "library" }, { name: "free" }] },
  },
};
const seen = (t: number, agent: string, place: string): RunEvent => ({ t, type: "observation", agent, observation: { place } }) as unknown as RunEvent;
const phase = (t: number, name: string): RunEvent => ({ t, type: "phase", name }) as unknown as RunEvent;

describe("arrivals: who reached each period's room", () => {
  const events = [
    phase(0, "class-1"),
    seen(2000, "Ana", "You are in classroom 1, on floor 1: 7 by 11 blocks; nobody else is here."),
    seen(3000, "Bruno", "You are in classroom 10, on floor 2."),
    seen(5000, "Ana", "You are in classroom 1, on floor 1."),
    seen(6000, "Tomas", "You are in classroom 1, on floor 1."),
    phase(10_000, "study-1"),
    seen(14_000, "Bruno", "You are in the library, on floor 4: 9 by 9 blocks."),
    phase(20_000, "free-1"),
    seen(21_000, "Ana", "You are in the library, on floor 4."),
  ];

  it("counts an agent once, from its first look inside, and only in the period's own room", () => {
    expect(arrivals(events, manifest)).toEqual([
      { phase: "class-1", room: "classroom-1", agents: 2, arrived: 1, seconds: [2] },
      { phase: "study-1", room: "library", agents: 2, arrived: 1, seconds: [4] },
    ]);
  });

  it("adds a room's periods up", () => {
    expect(Object.fromEntries(byRoom(arrivals(events, manifest)))).toEqual({ "classroom-1": { arrived: 1, agents: 2 }, library: { arrived: 1, agents: 2 } });
  });
});

describe("arrivals: how far each team climbed its quests", () => {
  it("gives each team's quest and each quest it finished, by period and seconds into it", () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-arrivals-"));
    writeFileSync(join(dir, "project.json"), JSON.stringify({
      quests: [{}, {}, {}], teams: [{ name: "team 1" }, { name: "team 2" }, { name: "team 3" }],
      reached: { "team 1": 3, "team 2": 1, "team 3": 3 }, done: { "team 1": 2, "team 2": 0, "team 3": 3 },
    }));
    const done = (t: number, team: string, quest: number) => ({ t, type: "world", project: "done", team, quest }) as unknown as RunEvent;
    const lines = questLines([phase(0, "project-1"), done(35_000, "team 1", 1), phase(90_000, "lunch-1"), done(100_000, "team 1", 2),
      done(101_000, "team 3", 1), done(102_000, "team 3", 2), done(103_000, "team 3", 3)], dir);
    expect(lines).toEqual(["",
      "team 1        on quest 3 of 3, 2 done: 1 project-1 +35 s, 2 lunch-1 +10 s",
      "team 2        on quest 1 of 3, 0 done",
      "team 3        all 3 quests done, 3 done: 1 lunch-1 +11 s, 2 lunch-1 +12 s, 3 lunch-1 +13 s"]);
  });
});

describe("arrivals: turns that changed nothing, and hits", () => {
  const ev = (e: Record<string, unknown>) => e as unknown as RunEvent;
  const events = [
    phase(0, "class-1"),
    ev({ type: "action", agent: "Ana", action: { action: "go_to_room", room: "library" } }),
    ev({ type: "result", agent: "Ana", ok: true, wasted: "on the way" }),
    ev({ type: "action", agent: "Ana", action: { action: "note", text: "a" } }),
    ev({ type: "result", agent: "Ana", ok: false, wasted: "already written" }),
    ev({ type: "action", agent: "Bruno", action: { action: "say", text: "hi" } }),
    ev({ type: "result", agent: "Bruno", ok: true }),
    ev({ type: "action", agent: "Bruno", action: { action: "collect", block: "oak_log", count: 2 } }),
    ev({ type: "result", agent: "Bruno", ok: false, message: "no oak_log within 32 blocks" }),
    ev({ type: "action", agent: "POWERVARO", human: true, action: { action: "say", text: "hi" } }),
    ev({ type: "hit", agent: "POWERVARO", victim: "Tomas", perceived: [{ name: "Tomas", how: "felt" }, { name: "Ana", how: "saw" }, { name: "Bruno", how: "saw" }] }),
    phase(1000, "free-afternoon-1"),
    ev({ type: "hit", agent: "POWERVARO", victim: "Tomas", perceived: [{ name: "Tomas", how: "felt" }, { name: "Carla", how: "heard" }] }),
  ];

  it("counts each agent's turns, walks into rooms and notes, and the wasted ones by why; people are left out", () => {
    expect(turnLines(events)).toEqual([
      "",
      "turns         4 actions: go_to_room 1 (25%), note 1 (25%), wasted 3 (75%): 1 on the way, 1 already written, 1 nothing to gather near",
      "Ana           2 actions, go_to_room 1, note 1, wasted 2 (1 on the way, 1 already written)",
      "Bruno         2 actions, go_to_room 0, note 0, wasted 1 (1 nothing to gather near)",
    ]);
  });

  it("lists every hit with who felt, saw and heard it", () => {
    expect(hitLines(events)).toEqual([
      "", "hits",
      "class-1       POWERVARO hit Tomas: felt Tomas; saw Ana, Bruno; heard -",
      "free-afternoon-1  POWERVARO hit Tomas: felt Tomas; saw -; heard Carla",
    ]);
  });
});

describe("arrivals: the grounds", () => {
  it("says how many blocks each night put back", () => {
    const ev = (e: Record<string, unknown>) => e as unknown as RunEvent;
    const lines = groundsLines([
      ev({ type: "world", grounds: [{ name: "the wood", x: 60, z: 0 }] }),
      ev({ type: "world", grounds: "refill", night: 1, placed: 12, blocks: { oak_log: 12 }, onPlayer: 0 }),
      ev({ type: "world", grounds: "refill", night: 2, placed: 30, blocks: { oak_log: 29, stone: 1 }, onPlayer: 1 }),
    ], { scenario: {} });
    expect(lines).toContain("refilled      night 1 12, night 2 30 (1 under someone)");
  });
});

describe("a campus run's score (pnpm probe)", () => {
  const dir = mkdtempSync(join(tmpdir(), "campus-score-"));
  const write = (f: string, v: unknown) => writeFileSync(join(dir, f), JSON.stringify(v));
  const act = (agent: string, result: object) => [{ type: "action", t: 1, agent, action: { action: "wait" } }, { type: "result", t: 2, agent, ok: true, ...result }];

  it("counts the turns that changed nothing beside the quests, classes and meals a change must not cost", () => {
    write("manifest.json", { scenario: { agents: [{ name: "Ana" }, { name: "Bruno" }], institution: { timetable: [{ name: "class", room: "classroom-1" }, { name: "lunch", room: "canteen" }] } } });
    write("project.json", { quests: [{}, {}, {}], teams: [{ name: "team 1" }], done: { "team 1": 2 } });
    write("hunger.json", { meal: "lunch", meals: { Ana: 1, Bruno: 0 } });
    writeFileSync(join(dir, "events.jsonl"), [
      { type: "phase", t: 0, name: "class-1" },
      { type: "observation", t: 1, agent: "Ana", observation: { place: "You are in classroom 1, on floor 2" } },
      ...act("Ana", {}), ...act("Bruno", { wasted: "already there" }), ...act("Bruno", { ok: false, message: "no oak_log within 32 blocks" }),
      ...act("Bruno", { ok: false, message: "no oak_log within 32 blocks; note not written: already in your notebook" }),
      ...act("Bruno", { ok: true, message: "you wrote it: no oak_log within 32 blocks" }), { type: "no_decision", t: 8, agent: "Ana" },
      { type: "phase", t: 9, name: "lunch-1" },
    ].map((e) => JSON.stringify(e)).join("\n"));
    const score = campusScore(dir)!;
    expect(score).toMatchObject({ turns: 5, wasted: 3, undecided: 1, quests: 2, questsOf: 3, class: 1, classOf: 2, meals: 1, mealsOf: 2 });
  });

  it("is none for a run that is no campus", () => {
    expect(campusScore(mkdtempSync(join(tmpdir(), "no-campus-")))).toBeUndefined();
  });
});

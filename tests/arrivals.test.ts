import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { arrivals, byRoom, questLines } from "../src/sim/arrivals.js";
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

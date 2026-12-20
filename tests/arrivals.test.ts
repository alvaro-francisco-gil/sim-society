import { describe, expect, it } from "vitest";
import { arrivals, byRoom } from "../src/sim/arrivals.js";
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

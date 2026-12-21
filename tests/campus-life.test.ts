import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { simHome } from "../src/env.js";
import { helloPolicy } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario, loadScenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

describe("the scripted policy on a campus", () => {
  const prev = process.env.SIM_HOME;
  let names: string;
  beforeAll(() => { ({ names } = writeTwoStorey()); });
  afterAll(() => restoreSimHome(prev));

  it("walks into the room each period's brief names, then greets and waits; answers mood in the middle", async () => {
    const scenario = Scenario.parse({
      id: "policy", description: "", world: "A house.", agents: [{ name: "Ana", description: "" }],
      actions: ["say", "go_to", "wait"],
      zones: [TWO_ZONE, { name: "upstairs", rooms: ["hall"] }],
      buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
      days: { count: 2, dayMinutes: 0.5, reflection: false, homes: { Ana: "dorm-1" } },
      mood: { every: 10 },
      institution: { timetable: [
        { name: "class", seconds: 15, open: ["campus"], brief: { "*": "Go to classroom-1 and listen." } },
        { name: "assembly", seconds: 15, brief: { "*": "Go to the hall." } },
      ] },
      budget: { seconds: 60, stepsPerAgent: 40 },
    });
    const r = await runInText({ scenario, scenarioSha256: "test", backend: helloPolicy(), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-policy-")) });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    const walks = events.filter((e) => e.type === "result" && /^you (are in|did not)/.test(String(e.message))).map((e) => e.message);
    expect(walks).toEqual(["you are in classroom 1", "you are in the hall", "you are in classroom 1", "you are in the hall"]);
    expect(events.filter((e) => e.type === "probe").every((e) => e.answer === 3)).toBe(true);
  });
});

describe("campus-life's timetable suggests", () => {
  const s = JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/campus-life.json"), "utf8"));
  const tt = s.institution.timetable as { name: string; seconds: number; open?: string[]; brief: Record<string, string> }[];

  it("closes no room in any period, and no brief orders a walk: each says what the timetable says", () => {
    expect(tt.filter((p) => p.open)).toEqual([]);
    for (const p of tt) for (const b of Object.values(p.brief)) {
      expect(b).toMatch(/^The timetable says: /);
      expect(b).not.toMatch(/\bGo to\b/);
    }
  });

  it("is a day of class 90 s, project 120 s, lunch 75 s and a free afternoon of 150 s, with the shelf of recipes in the library", () => {
    expect(tt.map((p) => [p.name, p.seconds])).toEqual([["class", 90], ["project", 120], ["lunch", 75], ["free-afternoon", 150]]);
    expect(s.project.shelf).toBe("library");
  });
});

const campus = existsSync(join(simHome(), "schematics", "campus.schem"));

describe.skipIf(!campus)("scenarios/campus-life.json", () => {
  const file = join(import.meta.dirname, "../scenarios/campus-life.json");

  it("is a teacher and eight students, a day of 6¾ minutes three times, everyone with a dorm", () => {
    const s = loadScenario(file).scenario;
    expect(s.agents).toHaveLength(9);
    expect(s.institution!.timetable.reduce((n, p) => n + p.seconds, 0)).toBe(s.days!.dayMinutes * 60);
    expect(s.days!.count).toBe(3);
    for (const a of s.agents) expect(s.days!.homes[a.name]).toMatch(/^dorm-\d+$/);
    expect(s.humans).toEqual([]);
  });

  it("takes a person as a student with two overrides, as docs/playing-the-features.md says", () => {
    const s = loadScenario(file, ['humans=["POWERVARO"]', "days.homes.POWERVARO=dorm-5"]).scenario;
    expect(s.humans).toEqual(["POWERVARO"]);
    expect(s.days!.homes.POWERVARO).toBe("dorm-5");
    expect(readFileSync(join(import.meta.dirname, "../docs/playing-the-features.md"), "utf8"))
      .toContain(`pnpm sim run scenarios/campus-life.json --backend openai --set 'humans=["POWERVARO"]' --set days.homes.POWERVARO=dorm-5`);
  });
});

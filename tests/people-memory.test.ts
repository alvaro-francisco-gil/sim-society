import { describe, expect, it } from "vitest";
import { LlmMind } from "../src/agent/mind.js";
import { justNowLines, renderObservation, type Observation } from "../src/agent/observation.js";
import { PeopleMemory, PeopleConfig, whenWords } from "../src/agent/people-memory.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { restates } from "../src/sim/run.js";
import { readFileSync } from "node:fs";

const obs = (o: Partial<Observation> = {}): Observation => ({
  t: 0, position: { x: 0, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000, inventory: {}, nearbyBlocks: {},
  nearbyPlayers: [], chat: [], ...o,
});

describe("a hit heads the observation", () => {
  it("says who hit whom just now, counts the same hit, and tells the one hit its health", () => {
    expect(justNowLines([{ how: "felt", by: "POWERVARO", victim: "Greta" }, { how: "felt", by: "POWERVARO", victim: "Greta" }], 19))
      .toEqual(["Just now: POWERVARO hit you twice. It hurt: your health is 19 of 20."]);
    expect(justNowLines([{ how: "saw", by: "POWERVARO", victim: "Tomas" }, { how: "heard" }], 20))
      .toEqual(["Just now: you saw POWERVARO hit Tomas.", "Just now: you heard a hit nearby."]);
  });

  it("puts them first, apart from the Seen list", () => {
    const text = renderObservation(obs({ health: 18, seen: ["Ana picked up 1 oak_log"], hits: [{ how: "felt", by: "POWERVARO", victim: "Me" }], lastResult: { ok: true, message: "done" } }));
    const lines = text.split("\n");
    expect(lines[0]).toBe("Just now: POWERVARO hit you. It hurt: your health is 18 of 20.");
    expect(lines[1]).toMatch(/^Your last action succeeded/);
    expect(text).toContain("Seen:\n  Ana picked up 1 oak_log");
    expect(text.split("Seen:")[1]).not.toMatch(/hit/);
  });
});

describe("what an agent keeps of each person", () => {
  const cfg = PeopleConfig.parse({});

  it("names the period and its day", () => {
    expect(whenWords("lunch-1")).toBe("day 1, lunch");
    expect(whenWords("free-afternoon-3")).toBe("day 3, free afternoon");
    expect(whenWords("tour-library")).toBe("presentation day");
    expect(whenWords(undefined)).toBe("earlier");
  });

  it("keeps a hit felt or seen, counts it again, and shows it only while one of them is near or named", () => {
    const m = new PeopleMemory("Greta", cfg);
    let now = "lunch-1";
    m.when = () => whenWords(now);
    expect(m.recall(obs({ hits: [{ how: "felt", by: "POWERVARO", victim: "Greta" }] }))).toContain("POWERVARO hit me (day 1, lunch)");
    now = "project-3";
    m.recall(obs({ hits: [{ how: "felt", by: "POWERVARO", victim: "Greta" }, { how: "saw", by: "POWERVARO", victim: "Tomas" }, { how: "heard" }] }));
    expect(m.recall(obs())).toBeUndefined();
    const near = m.recall(obs({ nearbyPlayers: [{ name: "POWERVARO", distance: 5 }] }))!;
    expect(near).toContain("POWERVARO hit me twice (day 1, lunch to day 3, project)");
    expect(near).toContain("I saw POWERVARO hit Tomas (day 3, project)");
    expect(m.recall(obs({ nearbyPlayers: [{ name: "POWERVARO", distance: 40 }] }))).toBeUndefined();
    const named = m.recall(obs({ chat: [{ from: "Ana", text: "did you see what Tomas went through?", t: 0 }] }))!;
    expect(named).toContain("I saw POWERVARO hit Tomas");
    expect(named).not.toContain("hit me");
    expect(m.state().kept).toHaveLength(2);
  });

  it("starts again from a life's state", () => {
    const m = new PeopleMemory("Greta", cfg);
    m.recall(obs({ hits: [{ how: "felt", by: "POWERVARO", victim: "Greta" }] }));
    const back = new PeopleMemory("Greta", cfg, JSON.parse(JSON.stringify(m.state())));
    expect(back.recall(obs({ nearbyPlayers: [{ name: "POWERVARO", distance: 3 }] }))).toContain("POWERVARO hit me");
  });
});

describe("temperaments", () => {
  it("are in the system prompt, and differ across campus-life's nine", () => {
    const mind = new LlmMind(new ScriptedBackend("t", () => "{}"), { persona: { name: "Hugo", description: "A student.", temperament: "Proud." }, world: "A campus.", memorySteps: 8, temperature: 0.7 });
    expect(mind.systemPrompt()).toContain("Your temperament: Proud.");
    // Read as written: parsing the scenario needs the campus schematic, which CI has not.
    const s = JSON.parse(readFileSync("scenarios/campus-life.json", "utf8")) as { agents: { temperament?: string }[]; mind: { people?: object } };
    const t = s.agents.map((a) => a.temperament);
    expect(t.every(Boolean)).toBe(true);
    expect(new Set(t).size).toBe(s.agents.length);
    expect(s.mind.people).toBeDefined();
  });
});

describe("a note that restates what is shown every turn", () => {
  const project = "you are in team 2 with Diego and Elena; your team works in classroom-3. Quest 1 of 7: a stone pickaxe.";
  it("is caught when its words are the Project or Timetable line's", () => {
    expect(restates("We need to go to classroom-3 for our project.", { project: "your team works in classroom-3; the project starts soon" })).toBe("Project");
    expect(restates("Team 2: Diego, Elena, classroom-3", { project })).toBe("Project");
    expect(restates("class in classroom 1, then project", { schedule: "now class in classroom 1, 27 s left; next: project" })).toBe("Timetable");
  });
  it("is let through when it says something new", () => {
    expect(restates("Felix has 3 cobblestone, Greta has the sticks; ask Tomas about the furnace", { project })).toBeUndefined();
    expect(restates("POWERVARO hit me at lunch", { project })).toBeUndefined();
    expect(restates("ok", { project })).toBeUndefined();
  });
});

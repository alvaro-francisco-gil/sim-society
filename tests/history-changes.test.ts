import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LlmMind, fitPrompt } from "../src/agent/mind.js";
import { Observation, observationChanges, renderObservation } from "../src/agent/observation.js";
import type { ChatMessage, CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { Scenario, recordedScenario } from "../src/sim/scenario.js";

const obs = (t: number, over: Partial<Observation> = {}): Observation => ({
  t, position: { x: t, y: 64, z: 0 }, health: 20, food: 20, timeOfDay: 1000, inventory: { oak_log: 2 }, nearbyBlocks: {},
  nearbyPlayers: [{ name: "Ana", distance: 3 }], chat: [], rooms: "hall, library", hunger: "fed", purse: "5 coins",
  project: "team red: you hold the plan", ...over,
});

describe("history as changes", () => {
  it("drops a block that did not change and names it once", () => {
    const a = renderObservation(obs(1)), b = renderObservation(obs(2, { inventory: { oak_log: 3 } }));
    const c = observationChanges(a, b);
    expect(c).toContain("Inventory: oak_log x3");
    expect(c).not.toContain("Rooms:");
    expect(c).not.toContain("Money:");
    expect(c).toMatch(/\(unchanged: Rooms, Hunger, Project, Around you, Money, Players\)$/);
  });

  it("always keeps Position, the last result, hits, Heard and Seen, even when the same", () => {
    const same = obs(1, {
      lastResult: { ok: true, message: "walked" }, seen: ["Ana took a log"],
      chat: [{ from: "Ana", text: "hi", t: 0 }], hits: [{ how: "heard", by: "?", victim: "?" } as never],
    });
    const c = observationChanges(renderObservation(same), renderObservation(same));
    for (const l of ["Just now: you heard a hit nearby.", "Your last action succeeded: walked", "Position:", "Heard:\n  Ana: hi", "Seen:\n  Ana took a log"]) expect(c).toContain(l);
    expect(c).toContain("(unchanged: Rooms, Hunger, Project, Inventory, Around you, Money, Players)");
  });

  it("sends the first remembered step whole, later ones as changes, and the current observation whole", async () => {
    let last: CompletionRequest | undefined;
    const mind = new LlmMind(new ScriptedBackend("capture", (req) => { last = req; return '{"action":"wait","seconds":5}'; }), {
      persona: { name: "Dario", description: "A carpenter." }, world: "A village.", memorySteps: 2, history: "changes", temperature: 0, promptChars: 1e6,
    });
    for (let i = 1; i <= 4; i++) await mind.decide(obs(i));
    const users = last!.messages.filter((m) => m.role === "user").map((m) => m.content);
    expect(users).toHaveLength(3);
    expect(users[0]).toContain("Rooms: hall, library");
    expect(users[1]).not.toContain("Rooms:");
    expect(users[1]).toContain("(unchanged:");
    expect(users[2]).toBe(renderObservation(obs(4)));
  });

  it("fits more remembered steps in the same budget, the first one sent still whole", () => {
    const history: ChatMessage[] = [1, 2, 3, 4, 5, 6].flatMap((i) => [{ role: "user" as const, content: renderObservation(obs(i)) }, { role: "assistant" as const, content: "{}" }]);
    const now: ChatMessage[] = [{ role: "user", content: "now" }];
    const budget = 6 + 3 + 3 * (history[0].content.length + 2);
    const whole = fitPrompt("system", history, now, budget);
    const changes = fitPrompt("system", history, now, budget, "changes");
    expect(changes.length).toBeGreaterThan(whole.length);
    expect(changes[0].content).toMatch(/^\(\d earlier steps? not shown\)\nPosition:.*\nRooms: hall, library/);
    expect(changes.reduce((n, m) => n + m.content.length, 0) + 6).toBeLessThanOrEqual(budget);
  });

  it("is whole by default, for every scenario and run recorded before it", () => {
    const raw = JSON.parse(readFileSync("scenarios/hello-world.json", "utf8"));
    expect(Scenario.parse(raw).mind.history).toBe("whole");
    expect(recordedScenario({ ...raw, mind: { memorySteps: 3 } }).mind.history).toBe("whole");
    expect(Scenario.parse(JSON.parse(readFileSync("scenarios/campus-life.json", "utf8"))).mind.history).toBe("changes");
    const history: ChatMessage[] = [1, 2].flatMap((i) => [{ role: "user" as const, content: renderObservation(obs(i)) }, { role: "assistant" as const, content: "{}" }]);
    expect(fitPrompt("s", history, [], null)).toEqual(history);
  });
});

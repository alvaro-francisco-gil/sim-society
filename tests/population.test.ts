import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { drawPopulation, Population } from "../src/sim/population.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const base = {
  id: "pop", description: "d", world: "w",
  agents: [{ name: "Ana", description: "You are curious." }],
  budget: { seconds: 20, stepsPerAgent: 3 },
  population: {
    seed: 4, count: 5, description: "You live here.",
    traits: [
      { name: "prior", values: [
        { value: "none", weight: 3 },
        { value: "some", weight: 1, text: "You laid patterns once.", notes: ["slot 1 is red_wool"] },
      ] },
      { name: "talk", values: [{ value: "quiet", text: "You speak little." }, { value: "chatty", text: "You talk a lot." }] },
    ],
  },
};

describe("a population", () => {
  it("draws the same profiles from the same seed, and others from another", () => {
    const a = Scenario.parse(base), b = Scenario.parse(base);
    expect(a.agents).toEqual(b.agents);
    expect(a.agents.map((x) => x.name)).toEqual(["Ana", "Bruno", "Carla", "Dario", "Elena"]);
    expect(a.agents.every((x) => x.profile?.prior && x.profile?.talk)).toBe(true);
    const c = Scenario.parse({ ...base, population: { ...base.population, seed: 5 } });
    expect(c.agents.map((x) => x.profile)).not.toEqual(a.agents.map((x) => x.profile));
  });

  it("adds trait sentences to descriptions and preloads notes", () => {
    const s = Scenario.parse(base);
    for (const ag of s.agents) {
      expect(ag.description).toMatch(/You speak little\.|You talk a lot\./);
      expect(!!ag.notes?.includes("slot 1 is red_wool")).toBe(ag.profile!.prior === "some");
    }
    expect(s.agents[0].description.startsWith("You are curious.")).toBe(true);
    expect(s.agents[1].description.startsWith("You live here.")).toBe(true);
  });

  it("follows the weights over many agents", () => {
    const s = Scenario.parse({ ...base, population: { ...base.population, count: 200 } });
    const some = s.agents.filter((x) => x.profile!.prior === "some").length;
    expect(some).toBeGreaterThan(30);
    expect(some).toBeLessThan(70);
    expect(new Set(s.agents.map((x) => x.name)).size).toBe(200);
    expect(s.agents.every((x) => /^[A-Za-z0-9_]{3,16}$/.test(x.name))).toBe(true);
  });

  it("is drawn once: a manifest's scenario read again is unchanged", () => {
    const once = Scenario.parse(base);
    expect(Scenario.parse(JSON.parse(JSON.stringify(once))).agents).toEqual(once.agents);
  });

  it("refuses theory vocabulary unless asked, and a count below the listed agents", () => {
    const theory = { ...base, population: { ...base.population, traits: [{ name: "m", values: [{ value: "hi", text: "You have high intrinsic motivation." }] }] } };
    expect(() => Scenario.parse(theory)).toThrow(/a theory's word/);
    expect(() => Scenario.parse({ ...theory, population: { ...theory.population, theoryWords: true } })).not.toThrow();
    expect(() => Scenario.parse({ ...base, population: { ...base.population, count: 0 } })).toThrow();
    const two = { ...base, agents: [...base.agents, { name: "Bruno", description: "x" }], population: { ...base.population, count: 1 } };
    expect(() => Scenario.parse(two)).toThrow(/fewer than the 2 agents listed/);
  });

  it("leaves listed agents alone with generatedOnly", () => {
    const p = Population.parse({ ...base.population, generatedOnly: true });
    const out = drawPopulation(p, base.agents);
    expect(out[0]).toEqual(base.agents[0]);
    expect(out[1].profile).toBeDefined();
  });

  it("runs: the manifest holds the profiles and the notebook starts with the notes", async () => {
    const s = Scenario.parse({ ...base, actions: ["wait", "note"] });
    const sawNote = new Set<string>();
    const backend = new ScriptedBackend("wait", (req) => {
      const who = s.agents.find((a) => req.system.includes(`You are ${a.name},`))!.name;
      if (JSON.stringify(req).includes("slot 1 is red_wool")) sawNote.add(who);
      return JSON.stringify({ action: "wait", seconds: 2 });
    });
    const r = await runInText({ scenario: s, scenarioSha256: "x", backend, label: "t", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "pop-")) });
    const manifest = JSON.parse(readFileSync(join(r.dir, "manifest.json"), "utf8"));
    expect(manifest.scenario.agents.map((a: { profile: unknown }) => a.profile)).toEqual(s.agents.map((a) => a.profile));
    expect([...sawNote].sort()).toEqual(s.agents.filter((a) => a.notes?.length).map((a) => a.name).sort());
    expect(sawNote.size).toBeGreaterThan(0);
  });
});

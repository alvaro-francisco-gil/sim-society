import { describe, expect, it } from "vitest";
import { parseInventory, parseNumber } from "../src/sim/humans.js";
import { Scenario } from "../src/sim/scenario.js";

describe("reading a person by server command", () => {
  it("counts the top-level items of an inventory, ignoring nested components", () => {
    const out = 'Guest has the following entity data: [{count: 3, Slot: 0b, id: "minecraft:apple"}, {components: {"minecraft:custom_name": \'{"text":"id: \\"minecraft:x\\""}\'}, count: 1, Slot: 1b, id: "minecraft:oak_log"}, {count: 2, Slot: 2b, id: "minecraft:apple"}]';
    expect(parseInventory(out)).toEqual({ apple: 5, oak_log: 1 });
    expect(parseInventory("Guest has the following entity data: []")).toEqual({});
    expect(parseInventory("No entity was found")).toEqual({});
  });

  it("reads a number, or nothing", () => {
    expect(parseNumber("Guest has the following entity data: 20.0f")).toBe(20);
    expect(parseNumber("Guest has the following entity data: 17")).toBe(17);
    expect(parseNumber("No entity was found")).toBeUndefined();
  });
});

describe("humans in a scenario", () => {
  const base = { id: "x", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 10, stepsPerAgent: 1 } };
  it("defaults to none, and a person cannot share an agent's name", () => {
    expect(Scenario.parse(base).humans).toEqual([]);
    expect(Scenario.parse({ ...base, humans: ["Guest"] }).humanJoinSeconds).toBe(300);
    expect(() => Scenario.parse({ ...base, humans: ["Ana"] })).toThrow(/both an agent and a person/);
  });
});

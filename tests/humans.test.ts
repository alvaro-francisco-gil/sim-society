import { describe, expect, it } from "vitest";
import { parseNumber, readInventory } from "../src/sim/humans.js";
import { Scenario } from "../src/sim/scenario.js";

describe("reading a person by server command", () => {
  it("reads an inventory slot by slot, past the kit's long items that cut the whole listing short", () => {
    const slots = [
      { id: "minecraft:written_book", count: 1 },
      { id: "minecraft:compass", count: 1 },
      { id: "minecraft:cobblestone", count: 3 },
      { id: "minecraft:stick", count: 1 },
      { id: "minecraft:stick", count: 1 },
    ];
    const rcon = (c: string): string => {
      const m = /Inventory\[(\d+)\]\.(id|count)$/.exec(c);
      const slot = m ? slots[Number(m[1])] : undefined;
      if (!m || !slot) return `Found no elements matching ${c.split(" ").pop()}`;
      return `Guest has the following entity data: ${m[2] === "id" ? `"${slot.id}"` : slot.count}`;
    };
    expect(readInventory(rcon, "Guest")).toEqual({ written_book: 1, compass: 1, cobblestone: 3, stick: 2 });
    expect(readInventory(() => "No entity was found", "Guest")).toEqual({});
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

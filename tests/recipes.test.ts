import minecraftData from "minecraft-data";
import { describe, expect, it } from "vitest";
import { gridWords, inputsFor, RECIPES } from "../src/world/recipes.js";

const mc = minecraftData("1.21.1");
const name = (id: unknown): string | undefined => (id === null || id === undefined ? undefined : mc.items[typeof id === "object" ? (id as { id: number }).id : (id as number)]?.name);

/** Every way Minecraft crafts an item: its inputs counted, and how many it makes. */
function minecraftRecipes(item: string): { from: Record<string, number>; makes: number; grid: number }[] {
  return (mc.recipes[mc.itemsByName[item].id] ?? []).map((r) => {
    const from: Record<string, number> = {};
    const cells = "inShape" in r && r.inShape ? r.inShape.flat() : (r as { ingredients: unknown[] }).ingredients;
    for (const c of cells) { const n = name(c); if (n) from[n] = (from[n] ?? 0) + 1; }
    const shape = "inShape" in r && r.inShape ? r.inShape : undefined;
    return { from, makes: (r.result as { count: number }).count, grid: shape ? Math.max(shape.length, ...shape.map((row) => row.length)) : Math.ceil(Math.sqrt(cells.length)) };
  });
}

describe("the engine's recipes are Minecraft 1.21.1's", () => {
  it("crafts each item from what Minecraft crafts it from, in the hand only when it fits the 2x2 grid", () => {
    for (const [item, r] of Object.entries(RECIPES).filter(([, r]) => r.at !== "furnace")) {
      const same = minecraftRecipes(item).find((m) => m.makes === r.makes && JSON.stringify(Object.entries(m.from).sort()) === JSON.stringify(Object.entries(r.from).sort()));
      expect(same, item).toBeDefined();
      if (r.at === "hand") expect(same!.grid, item).toBeLessThanOrEqual(2);
    }
  });

  it("smelts one raw item into one, with fuel for every eight", () => {
    expect(inputsFor("iron_ingot", 3)).toEqual({ times: 3, from: { raw_iron: 3, coal: 1 } });
    expect(inputsFor("iron_ingot", 9)!.from.coal).toBe(2);
    expect(inputsFor("stick", 5)).toEqual({ times: 2, from: { oak_planks: 4 } });
  });
});

describe("the crafting grids are Minecraft 1.21.1's shapes", () => {
  it("lays each shaped recipe's inputs where Minecraft does, top row first", () => {
    for (const [item, r] of Object.entries(RECIPES).filter(([, r]) => r.grid)) {
      const shapes = (mc.recipes[mc.itemsByName[item].id] ?? []).flatMap((m) => ("inShape" in m && m.inShape ? [m.inShape.map((row) => row.map((c) => name(c) ?? ""))] : []));
      expect(shapes.map((s) => JSON.stringify(s)), item).toContain(JSON.stringify(r.grid));
    }
  });

  it("draws a grid in words, a letter for each input", () => {
    expect(gridWords("stone_pickaxe")).toEqual(["stone_pickaxe, at the crafting table:", "[C][C][C]", "[ ][S][ ]", "[ ][S][ ]", "C = cobblestone, S = stick"]);
    expect(gridWords("iron_ingot")).toEqual(["Furnace: raw_iron on top, coal below"]);
    expect(gridWords("oak_planks")[0]).toBe("1 oak_log anywhere in your own 2x2 grid (E)");
  });
});

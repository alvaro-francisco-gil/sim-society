/**
 * The recipes the engine knows, as Minecraft 1.21.1 has them (tests/recipes.test.ts compares each with
 * minecraft-data): what the text twin can craft and smelt, and what a team project's quests are made of
 * (src/sim/project.ts). `at` is where it is made: in the hand (the inventory's 2x2 grid), at a crafting table,
 * or in a furnace, which burns FUEL.
 */
export interface Recipe { from: Record<string, number>; makes: number; at: "hand" | "crafting_table" | "furnace" }

export const RECIPES: Record<string, Recipe> = {
  oak_planks: { from: { oak_log: 1 }, makes: 4, at: "hand" },
  stick: { from: { oak_planks: 2 }, makes: 4, at: "hand" },
  crafting_table: { from: { oak_planks: 4 }, makes: 1, at: "hand" },
  torch: { from: { coal: 1, stick: 1 }, makes: 4, at: "hand" },
  iron_nugget: { from: { iron_ingot: 1 }, makes: 9, at: "hand" },
  paper: { from: { sugar_cane: 3 }, makes: 3, at: "crafting_table" },
  stone_pickaxe: { from: { cobblestone: 3, stick: 2 }, makes: 1, at: "crafting_table" },
  wooden_pickaxe: { from: { oak_planks: 3, stick: 2 }, makes: 1, at: "crafting_table" },
  iron_pickaxe: { from: { iron_ingot: 3, stick: 2 }, makes: 1, at: "crafting_table" },
  shield: { from: { oak_planks: 6, iron_ingot: 1 }, makes: 1, at: "crafting_table" },
  lantern: { from: { iron_nugget: 8, torch: 1 }, makes: 1, at: "crafting_table" },
  piston: { from: { oak_planks: 3, cobblestone: 4, iron_ingot: 1, redstone: 1 }, makes: 1, at: "crafting_table" },
  compass: { from: { iron_ingot: 4, redstone: 1 }, makes: 1, at: "crafting_table" },
  map: { from: { paper: 8, compass: 1 }, makes: 1, at: "crafting_table" },
  furnace: { from: { cobblestone: 8 }, makes: 1, at: "crafting_table" },
  iron_ingot: { from: { raw_iron: 1 }, makes: 1, at: "furnace" },
};

/** What a furnace burns, and how many items one of it smelts. */
export const FUEL = { item: "coal", smelts: 8 } as const;
/** How long one item takes in a furnace, in seconds. */
export const SMELT_SECONDS = 10;

/** What making `count` of an item takes: how many times the recipe runs, and every input (a furnace's fuel too). */
export function inputsFor(item: string, count: number): { times: number; from: Record<string, number> } | undefined {
  const r = RECIPES[item];
  if (!r) return undefined;
  const times = Math.ceil(count / r.makes);
  const from = Object.fromEntries(Object.entries(r.from).map(([i, n]) => [i, n * times]));
  if (r.at === "furnace") from[FUEL.item] = (from[FUEL.item] ?? 0) + Math.ceil(times / FUEL.smelts);
  return { times, from };
}

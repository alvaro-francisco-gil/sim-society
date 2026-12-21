/**
 * The recipes the engine knows, as Minecraft 1.21.1 has them (tests/recipes.test.ts compares each with
 * minecraft-data): what the text twin can craft and smelt, and what a team project's quests are made of
 * (src/sim/project.ts). `at` is where it is made: in the hand (the inventory's 2x2 grid), at a crafting table,
 * or in a furnace, which burns FUEL.
 */
export interface Recipe {
  from: Record<string, number>; makes: number; at: "hand" | "crafting_table" | "furnace";
  /** Where each input lies in the crafting grid, top row first ("" an empty cell); none for a recipe laid anywhere (shapeless). */
  grid?: string[][];
  /** Its id in Minecraft's recipe book, when not the item's own (`recipe give`). */
  book?: string;
}

export const RECIPES: Record<string, Recipe> = {
  oak_planks: { from: { oak_log: 1 }, makes: 4, at: "hand" },
  stick: { from: { oak_planks: 2 }, makes: 4, at: "hand", grid: [["oak_planks"], ["oak_planks"]] },
  crafting_table: { from: { oak_planks: 4 }, makes: 1, at: "hand", grid: [["oak_planks", "oak_planks"], ["oak_planks", "oak_planks"]] },
  torch: { from: { coal: 1, stick: 1 }, makes: 4, at: "hand", grid: [["coal"], ["stick"]] },
  iron_nugget: { from: { iron_ingot: 1 }, makes: 9, at: "hand" },
  paper: { from: { sugar_cane: 3 }, makes: 3, at: "crafting_table", grid: [["sugar_cane", "sugar_cane", "sugar_cane"]] },
  stone_pickaxe: { from: { cobblestone: 3, stick: 2 }, makes: 1, at: "crafting_table", grid: [["cobblestone", "cobblestone", "cobblestone"], ["", "stick", ""], ["", "stick", ""]] },
  wooden_pickaxe: { from: { oak_planks: 3, stick: 2 }, makes: 1, at: "crafting_table", grid: [["oak_planks", "oak_planks", "oak_planks"], ["", "stick", ""], ["", "stick", ""]] },
  iron_pickaxe: { from: { iron_ingot: 3, stick: 2 }, makes: 1, at: "crafting_table", grid: [["iron_ingot", "iron_ingot", "iron_ingot"], ["", "stick", ""], ["", "stick", ""]] },
  shield: { from: { oak_planks: 6, iron_ingot: 1 }, makes: 1, at: "crafting_table", grid: [["oak_planks", "iron_ingot", "oak_planks"], ["oak_planks", "oak_planks", "oak_planks"], ["", "oak_planks", ""]] },
  lantern: { from: { iron_nugget: 8, torch: 1 }, makes: 1, at: "crafting_table", grid: [["iron_nugget", "iron_nugget", "iron_nugget"], ["iron_nugget", "torch", "iron_nugget"], ["iron_nugget", "iron_nugget", "iron_nugget"]] },
  piston: { from: { oak_planks: 3, cobblestone: 4, iron_ingot: 1, redstone: 1 }, makes: 1, at: "crafting_table", grid: [["oak_planks", "oak_planks", "oak_planks"], ["cobblestone", "iron_ingot", "cobblestone"], ["cobblestone", "redstone", "cobblestone"]] },
  compass: { from: { iron_ingot: 4, redstone: 1 }, makes: 1, at: "crafting_table", grid: [["", "iron_ingot", ""], ["iron_ingot", "redstone", "iron_ingot"], ["", "iron_ingot", ""]] },
  map: { from: { paper: 8, compass: 1 }, makes: 1, at: "crafting_table", grid: [["paper", "paper", "paper"], ["paper", "compass", "paper"], ["paper", "paper", "paper"]] },
  furnace: { from: { cobblestone: 8 }, makes: 1, at: "crafting_table", grid: [["cobblestone", "cobblestone", "cobblestone"], ["cobblestone", "", "cobblestone"], ["cobblestone", "cobblestone", "cobblestone"]] },
  iron_ingot: { from: { raw_iron: 1 }, makes: 1, at: "furnace", book: "iron_ingot_from_smelting_raw_iron" },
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

/**
 * A recipe as a picture in words, for a blackboard (src/sim/project.ts): the 3 by 3 crafting grid row by row, each
 * cell a letter, and what each letter is; a furnace's two slots; a shapeless recipe's inputs, laid anywhere.
 */
export function gridWords(item: string): string[] {
  const r = RECIPES[item];
  if (!r) return [];
  if (r.at === "furnace") return [`Furnace: ${Object.keys(r.from).join(", ")} on top, ${FUEL.item} below`];
  const where = r.at === "crafting_table" ? "at the crafting table" : "in your own 2x2 grid (E)";
  if (!r.grid) return [`${Object.entries(r.from).map(([i, n]) => `${n} ${i}`).join(" and ")} anywhere ${where}`];
  const letters = new Map<string, string>();
  for (const i of r.grid.flat()) if (i && !letters.has(i)) {
    const first = i.replace(/^oak_/, "")[0].toUpperCase();
    letters.set(i, [...letters.values()].includes(first) ? i[1].toUpperCase() : first);
  }
  const rows = r.grid.map((row) => [...row, "", "", ""].slice(0, 3).map((c) => `[${c ? letters.get(c) : " "}]`).join(""));
  return [`${item}, ${where}:`, ...rows, [...letters].map(([i, l]) => `${l} = ${i}`).join(", ")];
}

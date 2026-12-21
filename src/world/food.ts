/**
 * Food as Minecraft 1.21.1 has it: how many points of the food bar each food item fills, and how long eating takes.
 * Minecraft applies these itself; the text twin eats by this table (src/world/text/world.ts), so the two agree.
 */

/** Points of the food bar (0 to 20) an item fills when eaten: vanilla's nutrition. */
export const FOOD_POINTS: Readonly<Record<string, number>> = {
  apple: 4, baked_potato: 5, beetroot: 1, beetroot_soup: 6, bread: 5, carrot: 3, cooked_beef: 8, cooked_chicken: 6,
  cooked_cod: 5, cooked_mutton: 6, cooked_porkchop: 8, cooked_rabbit: 5, cooked_salmon: 6, cookie: 2, golden_carrot: 6,
  melon_slice: 2, mushroom_stew: 6, potato: 1, pumpkin_pie: 8, rabbit_stew: 10, sweet_berries: 2,
};

export const FULL = 20;

/** Eating one item takes 32 ticks. */
export const EAT_MS = 1600;

/** The food items in an inventory, by item. */
export const foodIn = (inventory: Record<string, number>): Record<string, number> =>
  Object.fromEntries(Object.entries(inventory).filter(([item, n]) => n > 0 && FOOD_POINTS[item] !== undefined));

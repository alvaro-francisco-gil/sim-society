/** A role's outfit (the institution's outfits): leather armour dyed its colours, worn so people tell the teacher at a glance. */
const SLOTS = { head: "leather_helmet", chest: "leather_chestplate", legs: "leather_leggings", feet: "leather_boots" } as const;

/** The commands that put an outfit on, or, with none, those that take every piece off. */
export function outfitCommands(name: string, outfit?: Partial<Record<keyof typeof SLOTS, number>>): string[] {
  return (Object.keys(SLOTS) as (keyof typeof SLOTS)[]).flatMap((slot) => {
    if (!outfit) return [`item replace entity ${name} armor.${slot} with minecraft:air`];
    const rgb = outfit[slot];
    return rgb === undefined ? [] : [`item replace entity ${name} armor.${slot} with minecraft:${SLOTS[slot]}[dyed_color={rgb:${rgb},show_in_tooltip:false}]`];
  });
}

/**
 * The one thing a village finds when it arrives (docs/wild.md): a plain hall of planks with beds, a crafting table and a
 * chest of food. It belongs to nobody, says so nowhere, and can be taken down like anything else.
 */
export interface Shelter { commands: string[]; door: { x: number; y: number; z: number } }

/** Half its width (x) and depth (z), walls included. */
const W = 6, D = 4, HIGH = 4;

/** beds: how many; bread: loaves in the chest (one: with two, eight people counted the wrong one for four days, 2026-12-29). y: the top block of the ground at its middle. */
export function shelter(c: { x: number; z: number }, y: number, beds: number, bread: number): Shelter {
  const at = (dx: number, dy: number, dz: number) => `${c.x + dx} ${y + dy} ${c.z + dz}`;
  const box = (a: [number, number, number], b: [number, number, number], block: string) => `fill ${at(...a)} ${at(...b)} ${block}`;
  const out = [
    box([-W - 2, 1, -D - 3], [W + 2, HIGH + 6, D + 3], "air"),
    box([-W - 2, -3, -D - 3], [W + 2, -1, D + 3], "dirt"),
    box([-W - 2, 0, -D - 3], [W + 2, 0, D + 3], "grass_block"),
    box([-W, 0, -D], [W, HIGH, D], "oak_planks"),
    box([-W + 1, 1, -D + 1], [W - 1, HIGH - 1, D - 1], "air"),
    // Two open doorways two wide, on the long sides: a door is a wall to a walk.
    box([-1, 1, D], [0, 2, D], "air"), box([-1, 1, -D], [0, 2, -D], "air"),
    box([-W, 2, 0], [-W, 2, 0], "glass"), box([W, 2, 0], [W, 2, 0], "glass"),
  ];
  // Beds along both long walls, clear of the doorways, heads to the wall.
  const spots = [-5, -4, -3, 2, 3, 4].flatMap((x) => [[x, -1], [x, 1]] as const).slice(0, beds);
  for (const [x, side] of spots) {
    const facing = side < 0 ? "north" : "south";
    out.push(`setblock ${at(x, 1, side * (D - 2))} white_bed[part=foot,facing=${facing}]`, `setblock ${at(x, 1, side * (D - 1))} white_bed[part=head,facing=${facing}]`);
  }
  const stacks = Array.from({ length: Math.ceil(bread / 64) }, (_, i) => `{Slot:${i}b,id:"minecraft:bread",count:${Math.min(64, bread - 64 * i)}}`);
  out.push(`setblock ${at(W - 1, 1, 0)} chest[facing=west]{Items:[${stacks.join(",")}]}`, `setblock ${at(1, 1, 0)} crafting_table`, `setblock ${at(-2, 3, D - 1)} wall_torch[facing=north]`, `setblock ${at(1, 3, -D + 1)} wall_torch[facing=south]`);
  return { commands: out, door: { x: c.x, y: y + 1, z: c.z + D + 2 } };
}
/** The most beds it holds. */
export const SHELTER_BEDS = 12;

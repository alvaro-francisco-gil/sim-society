import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Cell, PlacedBuilding, fillCommands, mergeCells, planBoxes, plannedCells } from "../buildings.js";

/** A block as fill writes it: its id and its state, e.g. "grass_block[snowy=false]". */
export function blockState(bot: Bot, x: number, y: number, z: number): string {
  const b = bot.blockAt(new Vec3(x, y, z));
  if (!b) throw new Error(`the block at ${x} ${y} ${z} is not loaded: a building must stay near the agents`);
  const props = Object.entries(b.getProperties()).map(([k, v]) => `${k}=${String(v)}`);
  return props.length ? `${b.name}[${props.join(",")}]` : b.name;
}

/**
 * Builds the buildings with fill commands and returns the commands that put back every block they
 * changed, read from the world before building (block entities such as a chest's contents excepted).
 */
export function raiseBuildings(buildings: readonly PlacedBuilding[], bot: Bot, rcon: (cmd: string) => string): { built: string[]; undo: string[] } {
  const boxes = buildings.flatMap(planBoxes);
  const before: Cell[] = [];
  for (const c of plannedCells(boxes).values()) {
    const was = blockState(bot, c.x, c.y, c.z);
    if (was !== c.block) before.push({ ...c, block: was });
  }
  // First every changed cell to air, then what stood there from the bottom up: grass put back under
  // a block of the building turns to dirt, and a plant put back before its ground falls off.
  const undo = [
    ...mergeCells(before.map((c) => ({ ...c, block: "air" }))).flatMap(fillCommands),
    ...mergeCells(before.filter((c) => c.block !== "air")).sort((a, b) => a.y1 - b.y1).flatMap(fillCommands),
    "kill @e[type=item]",
  ];
  const built: string[] = [];
  for (const cmd of [...boxes.flatMap(fillCommands), "kill @e[type=item]"]) {
    const out = rcon(cmd);
    if (/not loaded|Unknown|Incorrect|Too many|Expected/.test(out)) {
      for (const u of undo) rcon(u);
      throw new Error(`${cmd}: ${out}`);
    }
    built.push(out);
  }
  return { built, undo };
}

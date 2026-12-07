/**
 * What an agent is told when it lays a block in a slot that already holds that block: a refusal,
 * not a success, with how much of the pad is done. Shared by the Minecraft body and the text world.
 *
 * Before this (2026-12-05, diffusion-12 in text), "slot N already holds X" came back as a success,
 * and agents with a full pad kept re-laying it: 1,548 of 1,699 place_at calls changed nothing.
 */
export function slotAlreadyHolds(slots: readonly string[], slot: number, block: string): string {
  const filled = slots.filter((b) => b !== "empty").length;
  const empty = slots.flatMap((b, i) => (b === "empty" ? [i + 1] : []));
  if (!empty.length)
    return `slot ${slot} already has ${block}, so nothing changed; the pad is full (${filled} of ${slots.length} slots filled). Placing more changes nothing: change a slot only to fix it, or do something else`;
  return `slot ${slot} already has ${block}, so nothing changed; ${filled} of ${slots.length} slots filled, empty: ${empty.join(", ")}`;
}

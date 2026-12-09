export interface ChatLine { from: string; text: string; t: number; private?: boolean }

/** What one agent perceives at one step. Plain data, so it is logged as-is and testable. */
export interface Observation {
  t: number;                       // ms since run start
  position: { x: number; y: number; z: number };
  /** Where the agent is, in physical words: inside a building or outdoors (src/world/buildings.ts). */
  place?: string;
  health: number;
  food: number;
  timeOfDay: number;               // 0..24000 game ticks
  inventory: Record<string, number>;
  nearbyBlocks: Record<string, number>;   // notable blocks within range, by count
  /** look: how the player looks from its last mood report, when mood is visible (src/sim/mood.ts). */
  nearbyPlayers: { name: string; distance: number; look?: string }[];
  chat: ChatLine[];                // heard since the last step
  seen?: string[];                 // what others did nearby since the last step
  world?: string[];                // what the world states about itself (a commons), every step
  lastResult?: { ok: boolean; message: string };
  /** What the agent holds of the run's currency, what it was paid since, what is for sale (src/sim/economy.ts). */
  purse?: string;
  /** Where the agent faces (src/analysis/look.ts): logged for gaze, never shown in the prompt. */
  look?: { yaw: number; pitch: number };
}

const r = (n: number) => Math.round(n);

/** The nearest players named in the prompt; the rest are counted. The log keeps them all (the judge's
 *  co-presence reads them). A village of 100 would otherwise name 99 people at every step. */
export const PLAYERS_SHOWN = 12;

/** What one prompt shows of what was heard: the most recent lines that fit in `heardChars` characters,
 *  at least the last one, and how many earlier ones it leaves out. The log keeps every line. Without
 *  a cap (runs recorded before it, 2026-12-10) everything is shown. */
export function heardLines(chat: readonly ChatLine[], heardChars?: number | null): { shown: string[]; dropped: number } {
  const all = chat.map((c) => `  ${c.from}${c.private ? " (to you only)" : ""}: ${c.text}`);
  if (heardChars == null) return { shown: all, dropped: 0 };
  let used = 0, i = all.length;
  while (i > 0 && (i === all.length || used + all[i - 1].length + 1 <= heardChars)) used += all[--i].length + 1;
  return { shown: all.slice(i), dropped: i };
}

export function renderObservation(o: Observation, heardChars?: number | null): string {
  const inv = Object.entries(o.inventory).map(([k, v]) => `${k} x${v}`).join(", ") || "empty";
  const blocks = Object.entries(o.nearbyBlocks).map(([k, v]) => `${k} x${v}`).join(", ") || "nothing notable";
  const shown = o.nearbyPlayers.slice(0, PLAYERS_SHOWN), more = o.nearbyPlayers.length - shown.length;
  const players = (shown.map((p) => `${p.name} (${r(p.distance)} m${p.look ? `, ${p.look}` : ""})`).join(", ") || "nobody in sight") + (more > 0 ? `, and ${more} more further away` : "");
  const heard = heardLines(o.chat, heardChars);
  const chat = heard.shown.length
    ? [...(heard.dropped ? [`  (${heard.dropped} earlier message${heard.dropped === 1 ? "" : "s"} not shown)`] : []), ...heard.shown].join("\n")
    : "  (silence)";
  const lines = [
    `Position: ${r(o.position.x)} ${r(o.position.y)} ${r(o.position.z)} | health ${r(o.health)}/20 | food ${r(o.food)}/20 | ${o.timeOfDay < 12000 ? "day" : "night"}`,
    ...(o.place ? [`Place: ${o.place}`] : []),
    `Inventory: ${inv}`,
    `Around you: ${blocks}`,
    ...(o.world?.length ? [`World: ${o.world.join("; ")}`] : []),
    ...(o.purse ? [`Money: ${o.purse}`] : []),
    `Players: ${players}`,
    `Heard:\n${chat}`,
  ];
  if (o.seen?.length) lines.push(`Seen:\n${o.seen.map((s) => `  ${s}`).join("\n")}`);
  if (o.lastResult) lines.unshift(`Your last action ${o.lastResult.ok ? "succeeded" : "failed"}: ${o.lastResult.message}`);
  return lines.join("\n");
}

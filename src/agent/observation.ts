export interface ChatLine { from: string; text: string; t: number; private?: boolean }

/** What one agent perceives at one step. Plain data, so it is logged as-is and testable. */
export interface Observation {
  t: number;                       // ms since run start
  position: { x: number; y: number; z: number };
  health: number;
  food: number;
  timeOfDay: number;               // 0..24000 game ticks
  inventory: Record<string, number>;
  nearbyBlocks: Record<string, number>;   // notable blocks within range, by count
  nearbyPlayers: { name: string; distance: number }[];
  chat: ChatLine[];                // heard since the last step
  seen?: string[];                 // what others did nearby since the last step
  world?: string[];                // what the world states about itself (a commons), every step
  lastResult?: { ok: boolean; message: string };
  /** Where the agent faces (src/analysis/look.ts): logged for gaze, never shown in the prompt. */
  look?: { yaw: number; pitch: number };
}

const r = (n: number) => Math.round(n);

export function renderObservation(o: Observation): string {
  const inv = Object.entries(o.inventory).map(([k, v]) => `${k} x${v}`).join(", ") || "empty";
  const blocks = Object.entries(o.nearbyBlocks).map(([k, v]) => `${k} x${v}`).join(", ") || "nothing notable";
  const players = o.nearbyPlayers.map((p) => `${p.name} (${r(p.distance)} m)`).join(", ") || "nobody in sight";
  const chat = o.chat.length ? o.chat.map((c) => `  ${c.from}${c.private ? " (to you only)" : ""}: ${c.text}`).join("\n") : "  (silence)";
  const lines = [
    `Position: ${r(o.position.x)} ${r(o.position.y)} ${r(o.position.z)} | health ${r(o.health)}/20 | food ${r(o.food)}/20 | ${o.timeOfDay < 12000 ? "day" : "night"}`,
    `Inventory: ${inv}`,
    `Around you: ${blocks}`,
    ...(o.world?.length ? [`World: ${o.world.join("; ")}`] : []),
    `Players: ${players}`,
    `Heard:\n${chat}`,
  ];
  if (o.seen?.length) lines.push(`Seen:\n${o.seen.map((s) => `  ${s}`).join("\n")}`);
  if (o.lastResult) lines.unshift(`Your last action ${o.lastResult.ok ? "succeeded" : "failed"}: ${o.lastResult.message}`);
  return lines.join("\n");
}

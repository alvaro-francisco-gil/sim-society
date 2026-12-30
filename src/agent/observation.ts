import type { HitNoticed } from "../world/hits.js";

export interface ChatLine { from: string; text: string; t: number; private?: boolean }

/** What one agent perceives at one step. Plain data, so it is logged as-is and testable. */
export interface Observation {
  t: number;                       // ms since run start
  position: { x: number; y: number; z: number };
  /** Where the agent is, in physical words: inside a building or outdoors (src/world/buildings.ts). */
  place?: string;
  /** The named rooms an agent can walk into by name (go_to_room), in one line (src/world/buildings.ts). */
  rooms?: string;
  /** The timetable as it stands: the period now and what comes next, or the passing bell (src/sim/institution.ts). */
  schedule?: string;
  /** The team project: one's team, who holds which piece, what to do next (src/sim/project.ts). */
  project?: string;
  /** The food bar in words, what being hungry costs, where the meal is (src/sim/hunger.ts). */
  hunger?: string;
  /** What the body feels, in words, in the open world: hunger, wounds, tiredness (src/world/wild.ts). */
  feel?: string;
  health: number;
  food: number;
  timeOfDay: number;               // 0..24000 game ticks
  inventory: Record<string, number>;
  nearbyBlocks: Record<string, number>;   // notable blocks within range, by count
  /** look: how the player looks from its last mood report, when mood is visible (src/sim/mood.ts). */
  nearbyPlayers: { name: string; distance: number; look?: string; /** Close by, with ground or a wall between. */ walled?: true }[];
  chat: ChatLine[];                // heard since the last step
  seen?: string[];                 // what others did nearby since the last step
  /** Hits felt, seen or heard since the last step (src/world/hits.ts): they head the prompt as "Just now:" lines. */
  hits?: HitNoticed[];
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

/** The most recent of `all` that fit in `maxChars` characters, at least the last one, and how many
 *  earlier ones are left out. Without a cap (runs recorded before it) everything is shown. */
function recentLines(all: string[], maxChars?: number | null): { shown: string[]; dropped: number } {
  if (maxChars == null) return { shown: all, dropped: 0 };
  let used = 0, i = all.length;
  while (i > 0 && (i === all.length || used + all[i - 1].length + 1 <= maxChars)) used += all[--i].length + 1;
  return { shown: all.slice(i), dropped: i };
}

/** What one prompt shows of what was heard, within `heardChars` (mind.heardChars). The log keeps every line. */
export function heardLines(chat: readonly ChatLine[], heardChars?: number | null): { shown: string[]; dropped: number } {
  return recentLines(chat.map((c) => `  ${c.from}${c.private ? " (to you only)" : ""}: ${c.text}`), heardChars);
}

/** What one prompt shows of what others were seen doing, within `seenChars` (mind.seenChars). The log keeps every line. */
export function seenLines(seen: readonly string[], seenChars?: number | null): { shown: string[]; dropped: number } {
  return recentLines(seen.map((x) => `  ${x}`), seenChars);
}

/** How much of what was heard and seen one prompt shows; no cap when absent. */
export interface PromptCaps { heardChars?: number | null; seenChars?: number | null }

const earlier = (n: number, what: string) => (n ? [`  (${n} earlier ${what}${n === 1 ? "" : "s"} not shown)`] : []);

/**
 * The hits since the last step, one line each, the same hit again counted: "Just now: POWERVARO hit you twice. It
 * hurt: your health is 19 of 20." A hit is felt in the body (a fist costs half a heart, and the peaceful server heals
 * it back), so the one hit is told its health; a witness is told who hit whom; one who only heard it, nothing more.
 */
export function justNowLines(hits: readonly HitNoticed[], health: number): string[] {
  const counts = new Map<string, number>();
  for (const h of hits) {
    const line = h.how === "felt" ? `${h.by} hit you` : h.how === "saw" ? `you saw ${h.by} hit ${h.victim}` : "you heard a hit nearby";
    counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  const times = (n: number) => (n === 1 ? "" : n === 2 ? " twice" : ` ${n} times`);
  return [...counts].map(([line, n]) => `Just now: ${line}${times(n)}.${line.endsWith(" hit you") ? ` It hurt: your health is ${r(health)} of 20.` : ""}`);
}

export function renderObservation(o: Observation, caps: PromptCaps = {}): string {
  const inv = Object.entries(o.inventory).map(([k, v]) => `${k} x${v}`).join(", ") || "empty";
  const blocks = Object.entries(o.nearbyBlocks).map(([k, v]) => `${k} x${v}`).join(", ") || "nothing notable";
  const shown = o.nearbyPlayers.slice(0, PLAYERS_SHOWN), more = o.nearbyPlayers.length - shown.length;
  const players = (shown.map((p) => `${p.name} (${r(p.distance)} m${p.walled ? ", behind the ground or a wall" : ""}${p.look ? `, ${p.look}` : ""})`).join(", ") || "nobody in sight") + (more > 0 ? `, and ${more} more further away` : "");
  const heard = heardLines(o.chat, caps.heardChars);
  const chat = heard.shown.length ? [...earlier(heard.dropped, "message"), ...heard.shown].join("\n") : "  (silence)";
  const seen = seenLines(o.seen ?? [], caps.seenChars);
  const lines = [
    `Position: ${r(o.position.x)} ${r(o.position.y)} ${r(o.position.z)} | health ${r(o.health)}/20 | food ${r(o.food)}/20 | ${o.timeOfDay < 12000 ? "day" : "night"}`,
    ...(o.place ? [`Place: ${o.place}`] : []),
    ...(o.rooms ? [`Rooms: ${o.rooms}`] : []),
    ...(o.schedule ? [`Timetable: ${o.schedule}`] : []),
    ...(o.feel ? [`You feel: ${o.feel}`] : []),
    ...(o.hunger ? [`Hunger: ${o.hunger}`] : []),
    ...(o.project ? [`Project: ${o.project}`] : []),
    `Inventory: ${inv}`,
    `Around you: ${blocks}`,
    ...(o.world?.length ? [`World: ${o.world.join("; ")}`] : []),
    ...(o.purse ? [`Money: ${o.purse}`] : []),
    `Players: ${players}`,
    `Heard:\n${chat}`,
  ];
  if (seen.shown.length) lines.push(`Seen:\n${[...earlier(seen.dropped, "sighting"), ...seen.shown].join("\n")}`);
  if (o.lastResult) lines.unshift(`Your last action ${o.lastResult.ok ? "succeeded" : "failed"}: ${o.lastResult.message}`);
  if (o.hits?.length) lines.unshift(...justNowLines(o.hits, o.health));
  return lines.join("\n");
}

/** How a remembered step's observation is shown (mind.history): whole, or only what changed since the step before. */
export type HistoryMode = "whole" | "changes";

/** Blocks a remembered step always keeps, changed or not: what happened, heard, seen, and where one stands. */
const ALWAYS = /^(Your last action|Just now|Heard|Seen|Position)\b/;

/** A rendered observation's labelled blocks: a line that starts a label, with its indented lines under it. */
function labelledBlocks(rendered: string): { label: string; text: string }[] {
  const out: { label: string; text: string }[] = [];
  for (const line of rendered.split("\n")) {
    if (out.length && /^\s/.test(line)) out[out.length - 1].text += `\n${line}`;
    else out.push({ label: line.split(":")[0], text: line });
  }
  return out;
}

/**
 * A remembered observation as changes (mind.history "changes"): the blocks that differ from the observation
 * before it, the last result, hits, Position, Heard and Seen always; the blocks left out named once at the end,
 * "(unchanged: Rooms, Money)". Both are rendered observations (renderObservation).
 */
export function observationChanges(previous: string, now: string): string {
  const before = new Set(labelledBlocks(previous).map((b) => b.text));
  const kept: string[] = [], same: string[] = [];
  for (const b of labelledBlocks(now)) {
    if (ALWAYS.test(b.text) || !before.has(b.text)) kept.push(b.text);
    else same.push(b.label);
  }
  return [...kept, ...(same.length ? [`(unchanged: ${same.join(", ")})`] : [])].join("\n");
}

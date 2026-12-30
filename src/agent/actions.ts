import { z } from "zod";

const name = z.string().min(1).max(40);

/** The ways one can set off (explore) and things are said to lie (src/world/wild.ts). */
export const DIRECTIONS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"] as const;

/** Every action an agent may take. The model answers with one JSON object of this shape. */
export const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("say"), text: z.string().min(1).max(300) }),
  z.object({ action: z.literal("go_to_player"), player: name }),
  z.object({ action: z.literal("go_to"), x: z.number(), y: z.number(), z: z.number() }),
  z.object({ action: z.literal("go_to_room"), room: name }),
  z.object({ action: z.literal("collect"), block: name, count: z.number().int().min(1).max(8) }),
  z.object({ action: z.literal("give"), player: name, item: name, count: z.number().int().min(1).max(64) }),
  z.object({ action: z.literal("craft"), item: name, count: z.number().int().min(1).max(16) }),
  z.object({ action: z.literal("smelt"), item: name, count: z.number().int().min(1).max(8) }),
  z.object({ action: z.literal("wait"), seconds: z.number().min(1).max(15) }),
  z.object({ action: z.literal("whisper"), player: name, text: z.string().min(1).max(300) }),
  z.object({ action: z.literal("place"), block: name }),
  z.object({ action: z.literal("eat"), item: name }),
  z.object({ action: z.literal("store"), item: name, count: z.number().int().min(1).max(64) }),
  z.object({ action: z.literal("take"), item: name, count: z.number().int().min(1).max(64) }),
  z.object({ action: z.literal("look_in_chest") }),
  z.object({ action: z.literal("place_at"), block: name, slot: z.number().int().min(1).max(32) }),
  z.object({ action: z.literal("note"), text: z.string().min(1).max(300) }),
  z.object({ action: z.literal("place_pattern"), blocks: z.array(name).min(1).max(32) }),
  z.object({ action: z.literal("press") }),
  z.object({ action: z.literal("done") }),
  z.object({ action: z.literal("study") }),
  z.object({ action: z.literal("restart_quest") }),
  z.object({ action: z.literal("pay"), player: name, amount: z.number().int().min(1).max(10000) }),
  z.object({ action: z.literal("buy"), item: name }),
  z.object({ action: z.literal("save_skill"), name: z.string().regex(/^[a-z0-9-]{1,40}$/, "a skill's name is lowercase words joined by -"), description: z.string().min(1).max(200), steps: z.number().int().min(1).max(32) }),
  z.object({ action: z.literal("use_skill"), name }),
  z.object({ action: z.literal("explore"), direction: z.enum(DIRECTIONS), blocks: z.number().int().min(8).max(96) }),
  z.object({ action: z.literal("hunt"), animal: name }),
  z.object({ action: z.literal("plant"), item: name, count: z.number().int().min(1).max(16).default(1) }),
  z.object({ action: z.literal("build"), block: name, x: z.number().int(), y: z.number().int(), z: z.number().int() }),
  z.object({ action: z.literal("dig"), x: z.number().int(), y: z.number().int(), z: z.number().int() }),
  z.object({ action: z.literal("look"), x: z.number(), y: z.number(), z: z.number() }),
  z.object({ action: z.literal("sleep") }),
  z.object({ action: z.literal("breed"), animal: name }),
  z.object({ action: z.literal("milk") }),
  z.object({ action: z.literal("hit"), player: name }),
  z.object({ action: z.literal("combine"), items: z.array(name).min(2).max(3) }),
  z.object({ action: z.literal("raise_child"), player: name, name: name.optional() }),
]);
export type Action = z.infer<typeof Action>;

export type ActionName = Action["action"];

/** Actions that change the world when they succeed (a skill needs one; a memory of one weighs more). */
export const CHANGES_WORLD: ReadonlySet<ActionName> = new Set(["collect", "give", "craft", "smelt", "place", "eat", "store", "take", "place_at", "place_pattern", "pay", "buy", "hunt", "plant", "build", "dig", "combine", "breed", "milk"]);
export const ACTION_NAMES = Action.options.map((o) => o.shape.action.value) as ActionName[];

const DOCS: [ActionName, string][] = [
  ["say", '{"action":"say","text":"..."}                      speak in public chat; every player hears it'],
  ["whisper", '{"action":"whisper","player":"<name>","text":"..."}  speak privately to one player'],
  ["go_to_player", '{"action":"go_to_player","player":"<name>"}       walk next to a player'],
  ["go_to", '{"action":"go_to","x":0,"y":64,"z":0}              walk to a position'],
  ["go_to_room", '{"action":"go_to_room","room":"<name>"}          walk into a room by its name (the rooms are listed under Rooms)'],
  ["collect", '{"action":"collect","block":"oak_log","count":3}   gather nearby blocks of a type outside any building and pick up what they drop (max 8); an item names its block: cobblestone is mined from stone, coal from coal_ore, raw_iron from iron_ore'],
  ["give", '{"action":"give","player":"<name>","item":"oak_log","count":1}   walk to a player and hand over items'],
  ["craft", '{"action":"craft","item":"oak_planks","count":4}   craft an item from your inventory (a crafting_table must be near for 3x3 recipes)'],
  ["smelt", '{"action":"smelt","item":"iron_ingot","count":3}  smelt an item at the nearest furnace from what you hold (raw_iron for iron_ingot), with coal as fuel; 10 s an item'],
  ["place", '{"action":"place","block":"oak_planks"}            put a block from your inventory on the ground next to you'],
  ["eat", '{"action":"eat","item":"bread"}                    eat food from your inventory'],
  ["look_in_chest", '{"action":"look_in_chest"}                         walk to the nearest chest and see what it holds'],
  ["store", '{"action":"store","item":"oak_log","count":2}      put items into the nearest chest'],
  ["take", '{"action":"take","item":"oak_log","count":2}       take items out of the nearest chest'],
  ["place_at", '{"action":"place_at","block":"red_wool","slot":1}   put a block from your inventory into a slot of the pad next to you (replaces what is there)'],
  ["place_pattern", '{"action":"place_pattern","blocks":["red_wool","blue_wool"]}   lay a whole pattern on the pad next to you in one go: the first block in slot 1, the next in slot 2, and so on ("empty" leaves a slot as it is)'],
  ["note", '{"action":"note","text":"..."}                      write in your notebook; only you read it, and you keep it'],
  ["wait", '{"action":"wait","seconds":5}                      do nothing for a while (max 15)'],
  ["pay", '{"action":"pay","player":"<name>","amount":3}         give some of your money to a player'],
  ["buy", '{"action":"buy","item":"<item>"}                    buy something the World sells, with your money'],
  ["study", '{"action":"study"}                                 read the shelf of books, in the room that holds it: the recipes of your team\'s quest and the next one, and a field guide to where each material is found'],
  ["restart_quest", '{"action":"restart_quest"}                         start your team\'s quest over: what was made from its pieces is taken back and the pieces are handed out again (once per quest each period)'],
  ["press",'{"action":"press"}                                 press the button on your name tag when something moves you'],
  ["done", '{"action":"done"}                                  finish here: you have done all you want to in this part, and act no more until the next one'],
  ["save_skill", '{"action":"save_skill","name":"lay-the-row","description":"...","steps":3}   save your last 3 actions as a skill to run again later; kept only if they all worked and changed the world (on a tested pad: only if the test shows them right)'],
  ["use_skill", '{"action":"use_skill","name":"lay-the-row"}          run a skill you saved: its actions in order, stopping at the first that fails'],
  ["explore", '{"action":"explore","direction":"north","blocks":48}   walk that way over open land to see what is there (8 to 96 blocks; north, north-east, east, ...)'],
  ["hunt", '{"action":"hunt","animal":"sheep"}                  chase the nearest animal or monster of a kind, kill it and pick up what it drops'],
  ["plant", '{"action":"plant","item":"wheat_seeds","count":4}   plant seeds, carrots or potatoes (you need a hoe to till the soil; they grow best by water) or a sapling; ripe crops are gathered with collect'],
  ["build", '{"action":"build","block":"oak_planks","x":0,"y":64,"z":0}   put a block from your inventory at a position, against a block already there'],
  ["dig", '{"action":"dig","x":0,"y":64,"z":0}                 dig out the block at a position and pick up what it drops'],
  ["look", '{"action":"look","x":0,"y":64,"z":0}                look at a position and see what block is there'],
  ["sleep", '{"action":"sleep"}                                 sleep in the nearest bed until morning (only at night)'],
  ["breed", '{"action":"breed","animal":"sheep"}                 feed two grown animals of a kind near you, so they have young (sheep and cows eat wheat, chickens wheat_seeds, pigs carrots)'],
  ["milk", '{"action":"milk"}                                  milk the nearest cow into a bucket you hold; a cow gives milk once a day, and it is drunk with eat (milk_bucket)'],
  ["hit", '{"action":"hit","player":"<name>"}                   hit a person next to you, once'],
  ["combine", '{"action":"combine","items":["<item>","<item>","<item>"]}   put one each of three things you hold together, to see whether something comes of it'],
  ["raise_child", '{"action":"raise_child","player":"<name>","name":"<a name>"}   choose to raise a child with another adult; it happens when both of you choose it on the same day, with food put by and a bed to spare'],
];

/** Offered only when a scenario names them: a world without name tags has no button to press, one
 *  without an economy (src/sim/economy.ts) has no money to pay or spend, a mind without a skill
 *  library (src/agent/skills.ts) has no skills to save or use, and a world without named rooms
 *  (src/world/rooms.ts) none to walk into (go_to_room comes with go_to there: withRooms), one without a furnace
 *  nothing to smelt, one without a team project's shelf of recipes (src/sim/project.ts) nothing to study, and one without a team project no quest to start over; exploring, hunting, planting, building, digging, looking, milking and sleeping belong to the open world (src/sim/wild.ts). done is a test of the battery's (src/battery/): elsewhere a part lasts its time. */
export const OPT_IN: readonly ActionName[] = ["smelt", "study", "restart_quest", "press", "done", "pay", "buy", "save_skill", "use_skill", "go_to_room", "explore", "hunt", "plant", "build", "dig", "look", "sleep", "breed", "milk", "hit", "combine", "raise_child"];
export const SKILL_ACTIONS: readonly ActionName[] = ["save_skill", "use_skill"];
const offered = (allowed?: readonly ActionName[]) => allowed ?? ACTION_NAMES.filter((n) => !OPT_IN.includes(n));

/** The actions on offer plus some more (an economy's pay and buy), whether the list was named or not. */
export function withActions(allowed: readonly ActionName[] | undefined, more: readonly ActionName[]): readonly ActionName[] | undefined {
  if (!more.length) return allowed;
  const base = offered(allowed);
  return [...base, ...more.filter((m) => !base.includes(m))];
}

/** In a world with named rooms, go_to_room wherever go_to is on offer. */
export function withRooms(allowed: readonly ActionName[] | undefined): readonly ActionName[] {
  const base = offered(allowed);
  return base.includes("go_to") && !base.includes("go_to_room") ? [...base, "go_to_room"] : base;
}

/** Where a note is written: as an action of its own, or beside any action ("note": "..."), wherever the note action
 *  would be offered (scenario `mind.notes`, docs/memory.md). */
export type NotesMode = "action" | "beside";
const NOTE_BESIDE_DOC = 'Any action may also carry "note":"..." to write in your notebook as you act; only you read it, and you keep it.';
const notesBeside = (allowed: readonly ActionName[] | undefined, notes: NotesMode) => notes === "beside" && offered(allowed).includes("note");
const offeredWith = (allowed: readonly ActionName[] | undefined, notes: NotesMode) => notes === "beside" ? offered(allowed).filter((n) => n !== "note") : offered(allowed);

/** How the actions' examples are filled in: "given", with values ("item":"oak_log","count":2); or "blank", with none
 *  ("item":"<item>","count":<number>): small models left with no goal play the values back (scenario `mind.examples`). */
export type ExamplesMode = "given" | "blank";
const blank = (doc: string) => doc
  .replace(/"(item|block|animal|direction)":"[a-z_]+"/g, '"$1":"<$1>"')
  .replace(/"(count|seconds|blocks|x|y|z)":-?\d+/g, (_, k: string) => `"${k}":<${/^[xyz]$/.test(k) ? k : "number"}>`);

/** How to answer, listing only the actions a scenario allows (all but the opt-in ones when none are named). */
export function actionDocs(allowed?: readonly ActionName[], notes: NotesMode = "action", examples: ExamplesMode = "given"): string {
  const lines = DOCS.filter(([n]) => offeredWith(allowed, notes).includes(n)).map(([, l]) => examples === "blank" ? blank(l) : l);
  return `Reply with exactly one JSON object and nothing else. Optionally include "thought" (one short sentence, private).${notesBeside(allowed, notes) ? `\n${NOTE_BESIDE_DOC}` : ""}\nActions:\n${lines.join("\n")}`;
}
export const ACTION_DOCS = actionDocs();

/** A note is set beside the action only with notes "beside". */
export interface Decision { action: Action; thought?: string; note?: string }

/** A quote left after a number ("z":-60"}): Qwen3-4B's one slip in 2,780 of 2,780 unterminated replies (campus runs, 2026-12-22). */
const QUOTE_AFTER_NUMBER = /(:\s*-?\d+(?:\.\d+)?)"(?=\s*[,}])/g;

/** The first JSON object in a model's reply, a <think> block skipped; one that does not read is tried again without
 *  quotes left after numbers. Throws with a reason. */
export function firstJsonObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  try { return readObject(cleaned); } catch (e) {
    const mended = cleaned.replace(QUOTE_AFTER_NUMBER, "$1");
    if (mended === cleaned) throw e;
    try { return readObject(mended); } catch { throw e; }
  }
}

function readObject(cleaned: string): Record<string, unknown> {
  const start = cleaned.indexOf("{");
  if (start < 0) throw new Error("no JSON object in the reply");
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(cleaned.slice(start, i + 1)) as Record<string, unknown>;
  }
  throw new Error("unterminated JSON object in the reply");
}

/** Extracts the first JSON object in the text and validates it. Throws with a reason. */
export function parseDecision(text: string, allowed?: readonly ActionName[], notes: NotesMode = "action"): Decision {
  const obj = firstJsonObject(text);
  const thought = typeof obj.thought === "string" ? obj.thought : undefined;
  delete obj.thought;
  const note = notesBeside(allowed, notes) && typeof obj.note === "string" && obj.note.trim() ? obj.note.trim().slice(0, 300) : undefined;
  delete obj.note;
  const r = Action.safeParse(obj);
  if (!r.success) throw new Error(`invalid action: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const ok = offeredWith(allowed, notes);
  if (!ok.includes(r.data.action)) throw new Error(`${r.data.action} is not possible here; the actions are ${ok.join(", ")}`);
  return { action: r.data, thought, ...(note ? { note } : {}) };
}

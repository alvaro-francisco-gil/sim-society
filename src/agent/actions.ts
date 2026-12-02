import { z } from "zod";

const name = z.string().min(1).max(40);

/** Every action an agent may take. The model answers with one JSON object of this shape. */
export const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("say"), text: z.string().min(1).max(300) }),
  z.object({ action: z.literal("go_to_player"), player: name }),
  z.object({ action: z.literal("go_to"), x: z.number(), y: z.number(), z: z.number() }),
  z.object({ action: z.literal("collect"), block: name, count: z.number().int().min(1).max(8) }),
  z.object({ action: z.literal("give"), player: name, item: name, count: z.number().int().min(1).max(64) }),
  z.object({ action: z.literal("craft"), item: name, count: z.number().int().min(1).max(16) }),
  z.object({ action: z.literal("wait"), seconds: z.number().min(1).max(15) }),
]);
export type Action = z.infer<typeof Action>;

export const ACTION_DOCS = `Reply with exactly one JSON object and nothing else. Optionally include "thought" (one short sentence, private).
Actions:
{"action":"say","text":"..."}                      speak in public chat; every player hears it
{"action":"go_to_player","player":"<name>"}       walk next to a player
{"action":"go_to","x":0,"y":64,"z":0}              walk to a position
{"action":"collect","block":"oak_log","count":3}   mine nearby blocks of a type and pick them up (max 8)
{"action":"give","player":"<name>","item":"oak_log","count":1}   walk to a player and hand over items
{"action":"craft","item":"oak_planks","count":4}   craft an item from your inventory (a crafting_table must be near for 3x3 recipes)
{"action":"wait","seconds":5}                      do nothing for a while (max 15)`;

export interface Decision { action: Action; thought?: string }

/** Extracts the first JSON object in the text and validates it. Throws with a reason. */
export function parseDecision(text: string): Decision {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  const start = cleaned.indexOf("{");
  if (start < 0) throw new Error("no JSON object in the reply");
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) {
      const obj = JSON.parse(cleaned.slice(start, i + 1)) as Record<string, unknown>;
      const thought = typeof obj.thought === "string" ? obj.thought : undefined;
      delete obj.thought;
      const r = Action.safeParse(obj);
      if (!r.success) throw new Error(`invalid action: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      return { action: r.data, thought };
    }
  }
  throw new Error("unterminated JSON object in the reply");
}

/**
 * The Bedrock resource pack Geyser sends a Switch player: JSON UI overrides that move the kit's sidebar (the
 * scoreboard panel) to the top-right corner, below the boss bar, and keep the chat in the top-left corner with
 * only the last `chatLines` messages. Java clients never see it. Bedrock merges a pack's UI file into the game's
 * own by element name, so only the properties set here change (vanilla: Mojang/bedrock-samples,
 * resource_pack/ui/scoreboards.json and hud_screen.json).
 */
import { createHash } from "node:crypto";
import { crc32 } from "node:zlib";

/** Stable ids: a client keeps one copy of the pack and replaces it when the version changes. */
const HEADER_UUID = "6f1d2a64-3c1e-4b7e-9a51-5b2f6d0c8e11";
const MODULE_UUID = "a3c9e0b2-7d44-4f18-8b6e-1e9f2c4d7a20";

export const DEFAULT_CHAT_LINES = 4;

/** `SIM_BEDROCK_CHAT_LINES`: how many chat messages stay on a Switch player's screen (1 to 20). */
export function chatLines(value: string): number {
  if (value.trim() === "") return DEFAULT_CHAT_LINES;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 20) throw new Error(`SIM_BEDROCK_CHAT_LINES: a whole number from 1 to 20, not ${value}`);
  return n;
}

/** The pack's UI files, by path inside the pack. */
export function uiFiles(lines: number): Record<string, string> {
  const scoreboards = {
    namespace: "scoreboard",
    // Vanilla anchors it right_middle. Down 24 px so a wide panel stays clear of the boss bar, top centre.
    scoreboard_sidebar: { anchor_from: "top_right", anchor_to: "top_right", offset: [-2, 24] },
  };
  const hud = {
    namespace: "hud",
    // Vanilla: the chat column is 40% of the screen, top-left, and keeps up to 50 messages until each fades.
    chat_panel: {
      size: ["75%", "100%c"],
      max_size: ["75%", "50%"],
      controls: [{
        stack_panel: {
          type: "stack_panel",
          anchor_from: "bottom_left",
          anchor_to: "bottom_left",
          factory: { name: "chat_item_factory", max_children_size: lines, control_ids: { chat_item: "chat_item@hud.chat_grid_item" } },
        },
      }],
    },
  };
  return {
    "ui/scoreboards.json": JSON.stringify(scoreboards, null, 2),
    "ui/hud_screen.json": JSON.stringify(hud, null, 2),
  };
}

/** The manifest; its version follows the UI files, so a client takes a changed pack. */
export function manifest(ui: Record<string, string>): string {
  const h = createHash("sha256");
  for (const k of Object.keys(ui).sort()) h.update(k).update(ui[k]);
  const patch = parseInt(h.digest("hex").slice(0, 6), 16) % 100000;
  const version = [1, 0, patch];
  return JSON.stringify({
    format_version: 2,
    header: { name: "sim-society kit (Bedrock)", description: "The campus kit's panel top-right, chat top-left", uuid: HEADER_UUID, version, min_engine_version: [1, 21, 0] },
    modules: [{ type: "resources", uuid: MODULE_UUID, version }],
  }, null, 2);
}

/** Every file of the pack. */
export function packFiles(lines: number): Record<string, string> {
  const ui = uiFiles(lines);
  return { "manifest.json": manifest(ui), ...ui };
}

/** A zip of the files, stored without compression (an .mcpack is a zip). */
export function zip(files: Record<string, string>): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text, "utf8"), path = Buffer.from(name, "utf8"), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(path.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(path.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, path, data);
    centrals.push(central, path);
    offset += local.length + path.length + data.length;
  }
  const dir = Buffer.concat(centrals), n = Object.keys(files).length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10);
  end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

import { describe, expect, it } from "vitest";
import { crc32 } from "node:zlib";
import { chatLines, DEFAULT_CHAT_LINES, manifest, packFiles, uiFiles, zip } from "../src/world/minecraft/bedrock-pack.js";

/** The stored entries of a zip, read back through its central directory. */
function unzip(buf: Buffer): Record<string, string> {
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const n = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const out: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    expect(buf.readUInt32LE(at)).toBe(0x02014b50);
    const crc = buf.readUInt32LE(at + 16), size = buf.readUInt32LE(at + 20), nameLen = buf.readUInt16LE(at + 28), local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    expect(buf.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + buf.readUInt16LE(local + 26);
    const data = buf.subarray(start, start + size);
    expect(crc32(data)).toBe(crc);
    out[name] = data.toString("utf8");
    at += 46 + nameLen;
  }
  return out;
}

describe("the Bedrock kit pack", () => {
  it("keeps the chosen number of chat messages", () => {
    const hud = JSON.parse(uiFiles(6)["ui/hud_screen.json"]);
    expect(hud.namespace).toBe("hud");
    expect(hud.chat_panel.controls[0].stack_panel.factory).toMatchObject({ name: "chat_item_factory", max_children_size: 6 });
  });

  it("puts the sidebar top-right, below the boss bar", () => {
    const sb = JSON.parse(uiFiles(4)["ui/scoreboards.json"]);
    expect(sb).toMatchObject({ namespace: "scoreboard", scoreboard_sidebar: { anchor_from: "top_right", anchor_to: "top_right" } });
    expect(sb.scoreboard_sidebar.offset[1]).toBeGreaterThan(0);
  });

  it("changes its version, never its ids, when the content changes", () => {
    const a = JSON.parse(manifest(uiFiles(4))), b = JSON.parse(manifest(uiFiles(5)));
    expect(a.header.uuid).toBe(b.header.uuid);
    expect(a.modules[0].uuid).toBe(b.modules[0].uuid);
    expect(a.header.version).not.toEqual(b.header.version);
    expect(a.modules[0].version).toEqual(a.header.version);
    expect(JSON.parse(manifest(uiFiles(4))).header.version).toEqual(a.header.version);
  });

  it("zips into an mcpack that reads back whole", () => {
    const files = packFiles(4);
    expect(unzip(zip(files))).toEqual(files);
    expect(Object.keys(files).sort()).toEqual(["manifest.json", "ui/hud_screen.json", "ui/scoreboards.json"]);
  });

  it("reads SIM_BEDROCK_CHAT_LINES", () => {
    expect(chatLines("")).toBe(DEFAULT_CHAT_LINES);
    expect(chatLines("8")).toBe(8);
    for (const bad of ["0", "21", "2.5", "lots"]) expect(() => chatLines(bad)).toThrow(/SIM_BEDROCK_CHAT_LINES/);
  });
});

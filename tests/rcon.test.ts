import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHADOWED, vanilla } from "../src/world/minecraft/rcon.js";

/** Minecraft 1.21.1's own commands a plugin could shadow by registering one of the same name. */
const VANILLA = ["advancement", "attribute", "ban", "bossbar", "clear", "clone", "damage", "data", "datapack", "debug", "defaultgamemode",
  "difficulty", "effect", "enchant", "execute", "experience", "fill", "fillbiome", "forceload", "function", "gamemode", "gamerule", "give",
  "help", "item", "kick", "kill", "list", "locate", "loot", "me", "msg", "op", "pardon", "particle", "place", "playsound", "random", "recipe",
  "reload", "return", "ride", "say", "schedule", "scoreboard", "seed", "setblock", "setworldspawn", "spawnpoint", "spectate", "spreadplayers",
  "stop", "stopsound", "summon", "tag", "team", "teammsg", "teleport", "tell", "tellraw", "tick", "time", "title", "tm", "tp", "trigger",
  "w", "weather", "whitelist", "worldborder", "xp"];

describe("rcon commands the kit shadows", () => {
  it("names every vanilla command the kit registers again", () => {
    const yml = readFileSync(new URL("../infra/minecraft/plugin/src/main/resources/plugin.yml", import.meta.url), "utf8");
    const kit = [...yml.matchAll(/^ {2}([a-z]+):$/gm)].map((m) => m[1]);
    expect(kit.length).toBeGreaterThan(5);
    expect(kit.filter((c) => VANILLA.includes(c)).sort()).toEqual([...SHADOWED].sort());
  });

  it("sends give as Minecraft's, alone or after execute ... run", () => {
    expect(vanilla("give Ana minecraft:cooked_beef 2")).toBe("minecraft:give Ana minecraft:cooked_beef 2");
    expect(vanilla("execute at Ana run give Ana bread 2")).toBe("execute at Ana run minecraft:give Ana bread 2");
    expect(vanilla("minecraft:give Ana bread 2")).toBe("minecraft:give Ana bread 2");
    expect(vanilla("simkit give Ana")).toBe("simkit give Ana");
    expect(vanilla("tellraw Ana \"give it\"")).toBe("tellraw Ana \"give it\"");
  });
});

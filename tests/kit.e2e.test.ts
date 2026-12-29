// pnpm test:e2e tests/kit.e2e.test.ts: needs Docker, the accepted EULA and SIM_HOME/schematics/campus.schem; skipped without it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import mineflayer, { type Bot } from "mineflayer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { here } from "../src/world/minecraft/which.js";
import { loadEnv, simHome } from "../src/env.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import type { RunEvent } from "../src/sim/log.js";
import { runInMinecraft } from "../src/sim/minecraft-run.js";
import { Scenario } from "../src/sim/scenario.js";
import { rcon, restore } from "../src/world/minecraft/server.js";
import { baseSnapshot } from "./e2e-world.js";
import { defaultSkin, skinProfiles } from "../src/world/minecraft/skins.js";

loadEnv();
const present = existsSync(join(simHome(), "schematics", "campus.schem"));
/** The teacher's skin, when this machine has its picture (downloaded by hand, never committed). */
const skin = existsSync(join(simHome(), "skins", "teacher.png"));

/**
 * A person on the campus with the student kit: a plain Mineflayer bot (Tester) stands in for a real client,
 * right-clicks the book and clicks through its menus as a person would, then holds the compass. Tomas, the
 * teacher, only waits. The passing bell rings 10 s before class ends.
 */
const scenario = () => Scenario.parse({
  id: "e2e-kit",
  description: "A person buys, pays and finds a room through the student kit, and gets it taken back at the end.",
  world: "A campus.",
  agents: [{ name: "Tomas", description: "" }],
  humans: ["Tester"],
  humanJoinSeconds: 30,
  setup: ["time set day", "gamerule doDaylightCycle false", "gamerule doWeatherCycle false", "weather clear"],
  spread: { biome: "minecraft:plains", radius: 2 },
  actions: ["say", "whisper", "go_to", "wait"],
  zones: [{ name: "campus", x1: -48, z1: -49, x2: 48, z2: 49 }],
  buildings: { list: [{ zone: "campus", schematic: "campus.schem", names: "rooms/campus.names.json" }] },
  days: { count: 2, dayMinutes: 1, reflection: false, homes: { Tomas: "dorm-9", Tester: "dorm-5" } },
  economy: { start: 10, pay: { radius: 200 }, shop: [{ item: "notes", price: 4, text: "a stone pickaxe takes 3 cobblestone" }] },
  institution: {
    roles: { assigned: { Tomas: "teacher" }, default: "student" },
    outfits: { teacher: { chest: 5978665, legs: 3026486, feet: 1973019 } },
    ...(skin ? { skins: { teacher: "teacher.png" } } : {}),
    passing: 10,
    timetable: [
      { name: "class", seconds: 40, room: "classroom-1", brief: { "*": "Go to classroom-1." } },
      { name: "free", seconds: 20, brief: { "*": "Free time: go where you like." } },
    ],
  },
  budget: { seconds: 120, stepsPerAgent: 40 },
  actionTimeoutSeconds: 20,
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A chat component as text, whether Mineflayer hands over a string, a ChatMessage or plain JSON. */
const text = (v: unknown): string => typeof v === "string" ? v : v && String(v) !== "[object Object]" ? String(v) : JSON.stringify(v);

describe.skipIf(!present)("the student kit on the campus", () => {
  let tester: Bot, onlooker: Bot;
  let events: RunEvent[];
  let dir: string;
  const titles: string[] = [];
  const scores: string[] = [];
  const chat: string[] = [];
  const onlookerChat: string[] = [];
  const teams: string[] = [];
  const windows: string[] = [];
  const seen: Record<string, unknown> = {};
  const packets: Record<string, number> = {};
  let packUrl: string | undefined;
  /** The command tree the server last declared to the tester: what a person's client lists when they type `/`. */
  let tree: { rootIndex: number; nodes: { children: number[]; extraNodeData?: { name?: string } }[] } | undefined;

  const kitIn = (b: Bot) => b.inventory.items().filter((i) => i.name === "book" || i.name === "compass").map((i) => i.name).sort();
  const labels = (b: Bot) => Object.values(b.entities).filter((e) => e.name === "text_display").length;
  const nextWindow = () => new Promise<{ title: string; slots: (unknown | null)[] }>((r) => tester.once("windowOpen", (w) => {
    const title = typeof w.title === "string" ? w.title : JSON.stringify(w.title);
    windows.push(title);
    r({ title, slots: w.slots });
  }));
  /** Right-clicks the book, then clicks the given slots one menu after another. */
  const clickThrough = async (...slots: number[]) => {
    tester.setQuickBarSlot(0);
    let open = nextWindow();
    tester.activateItem();
    await open;
    for (const [i, s] of slots.entries()) {
      open = nextWindow();
      await tester.clickWindow(s, 0, 0);
      if (i < slots.length - 1) await open;
    }
    await sleep(1500);
  };

  beforeAll(async () => {
    await restore(await baseSnapshot());
    tester = mineflayer.createBot({ username: "Tester", host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
    await new Promise<void>((r) => tester.once("spawn", () => r()));
    tester.on("title", (t) => { titles.push(text(t)); });
    // The sidebar's lines, as the server sends them (Mineflayer's scoreboard drops their display names).
    tester._client.on("packet", (data: unknown, meta: { name: string }) => { if (/score|objective/.test(meta.name)) scores.push(`${meta.name} ${JSON.stringify(data)}`); });
    tester.on("messagestr", (m) => { chat.push(m); });
    // The action bar, where the kit's short replies go: Mineflayer leaves it out of its chat events.
    tester._client.on("packet", (data: { url?: string; text?: unknown }, meta: { name: string }) => {
      packets[meta.name] = (packets[meta.name] ?? 0) + 1;
      if (meta.name === "declare_commands") tree = data as unknown as typeof tree;
      if (meta.name === "add_resource_pack") packUrl = data.url;
      if (meta.name === "action_bar") chat.push(text(data.text));
      if (meta.name === "teams") teams.push(JSON.stringify(data));
    });
    onlooker = mineflayer.createBot({ username: "Onlooker", host: "127.0.0.1", port: here().port, version: "1.21.1", auth: "offline" });
    await new Promise<void>((r) => onlooker.once("spawn", () => r()));
    onlooker.on("messagestr", (m) => { onlookerChat.push(m); });

    void (async () => {
      // The kit comes once the campus is built and the run begins.
      for (let i = 0; i < 600 && kitIn(tester).length < 2; i++) await sleep(250);
      await sleep(3000);
      seen.kit = kitIn(tester);
      seen.slot0 = tester.inventory.slots[36]?.name;
      // The pack taken, as a person's client does: the panels replace the sidebar, the schedule leaves chat.
      tester.acceptResourcePack();
      rcon("tp Onlooker Tester");
      await sleep(3000);
      seen.labels = labels(tester);
      seen.onlookerLabels = labels(onlooker);
      seen.bossBars = Object.values((tester as unknown as { bossBars?: Record<string, { title: unknown }> }).bossBars ?? {}).map((b) => text(b.title));
      seen.tomasWears = Object.values(tester.players.Tomas?.entity?.equipment ?? {}).filter(Boolean).map((i) => (i as { name: string }).name);
      seen.compassBefore = tester.spawnPoint?.clone();
      onlooker.chat("hi all");
      // The book, its buttons from the top-left: Talk to…, Pay someone, Shop, My role, Help, Hide (no project here).
      await clickThrough(2, 0);              // Shop → notes
      rcon("gamemode spectator Onlooker");   // left out of the people menus: only Tomas is near enough
      await clickThrough(1, 0, 2);           // Pay → Tomas → 3
      tester.chat("!role");
      rcon("tp Tester Tomas");
      await sleep(1500);
      await clickThrough(0, 0);              // Talk to… → Tomas
      seen.talking = chat.filter((m) => /goes to Tomas only/.test(m)).length;
      await sleep(1500);
      seen.label = chat.filter((m) => /Chat: Tomas/.test(m)).length;
      tester.chat("hello teacher");          // a whisper to Tomas, as /msg Tomas would
      await sleep(1500);
      tester.chat("/all");
      await sleep(1000);
      // Read from the declared tree, as a person's client does; Mineflayer's tabComplete("/") asks the server, which answers from all its commands.
      seen.commands = tree ? tree.nodes[tree.rootIndex].children.map((i) => tree!.nodes[i].extraNodeData?.name) : [];
      seen.payNames = (await tester.tabComplete("/pay ")).map((c) => (typeof c === "string" ? c : (c as { match: string }).match));
      tester.chat("/gamemode creative");
      await sleep(1000);
      seen.unknown = chat.filter((m) => /Unknown command\. Yours: \/chat/.test(m)).length;
      tester.chat("/chat");
      await sleep(1000);
      seen.switchLine = chat.filter((m) => /^Chat goes to: \[Everyone\]/.test(m)).length;
      seen.allReply = chat.filter((m) => /talk to everyone again/.test(m)).at(-1);
      const rooms = Object.values(JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/rooms/campus.names.json"), "utf8")).rooms as Record<string, { name: string }>).map((r) => r.name).sort();
      tester.setQuickBarSlot(1);             // the compass, right-clicked: Where is… → library
      let open = nextWindow();
      tester.activateItem();
      await open;
      open = nextWindow();
      await tester.clickWindow(rooms.indexOf("library"), 0, 0);
      await sleep(2500);
      tester.setQuickBarSlot(0);
      seen.compassAfter = tester.spawnPoint?.clone();
      const dust = () => packets.world_particles ?? 0;
      const before = dust();
      tester.setQuickBarSlot(1);             // the compass in hand: its trail on the floor
      await sleep(6000);
      seen.trailDust = dust() - before;
      tester.setQuickBarSlot(0);
      await sleep(1000);
      const after = dust();
      await sleep(3000);
      seen.dustWithoutCompass = dust() - after;
      seen.panel = Object.values((tester as unknown as { bossBars?: Record<string, { title: unknown }> }).bossBars ?? {}).map((b) => text(b.title)).join(" | ");
      tester.chat("/hud right 300");
      await sleep(1000);
      seen.rightReply = chat.filter((m) => /Profile's right edge/.test(m)).at(-1);
      seen.saved = JSON.parse(readFileSync(join(simHome(), "minecraft", "plugins", "SimKit", "hud.json"), "utf8")).Tester;
      tester.chat(`/hud right ${205}`);
      tester.chat("/hud");
      await sleep(1000);
      seen.hudReply = chat.filter((m) => /Screen/.test(m)).at(-1);
      tester.chat("/hud");
      if (packUrl) {
        const res = await fetch(packUrl);
        seen.pack = res.status;
        seen.packEntries = Buffer.from(await res.arrayBuffer()).toString("latin1").match(/assets\/minecraft\/textures\/entity\/player\/[a-z]+\/[a-z]+\.png/g) ?? [];
      }
      seen.tomasUuid = tester.players.Tomas?.uuid;
    })();

    const run = await runInMinecraft({ scenario: scenario(), scenarioSha256: "e2e", backend: new ScriptedBackend("tomas", () => '{"action":"wait","seconds":10}'), label: "e2e", seed: 0, freshWorld: false });
    dir = run.dir;
    events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    await sleep(2000);
    seen.kitAfter = kitIn(tester);
    seen.labelsAfter = labels(tester);
  }, 900_000);
  afterAll(() => { tester?.quit(); onlooker?.quit(); });

  it("hands the person a book and a compass, and takes them back at the end", () => {
    expect(seen.kit).toEqual(["book", "compass"]);
    expect(seen.slot0).toBe("book");
    expect(seen.kitAfter).toEqual([]);
  });

  it("shows the room labels and the signs on the way to the person only, and removes them at the end", () => {
    expect(seen.labels).toBeGreaterThan(5);
    expect(events.filter((e) => e.type === "setup" && String(e.command).startsWith("signs ")).length).toBeGreaterThan(0);
    expect(seen.onlookerLabels).toBe(0);
    expect(seen.labelsAfter).toBe(0);
  });

  it("dresses the teacher, and names him Prof. to the person only", () => {
    expect(seen.tomasWears).toEqual(expect.arrayContaining(["leather_chestplate", "leather_leggings", "leather_boots"]));
    expect(teams.join("\n")).toMatch(/simkit_lead.*Prof\./);
    const tomasInventory = events.filter((e) => e.type === "observation" && e.agent === "Tomas").flatMap((e) => Object.keys((e.observation as { inventory?: object })?.inventory ?? {}));
    expect(tomasInventory.filter((i) => i.startsWith("leather"))).toEqual([]);
  });

  it.skipIf(!skin)("shows the teacher in his skin: a default skin the pack replaces, his alone in the run", () => {
    const [p] = skinProfiles(["Tomas", "Tester"], [{ name: "Tomas", file: "teacher.png" }]);
    expect(seen.tomasUuid).toBe(p.uuid);
    expect(defaultSkin(String(seen.tomasUuid))).toBe(p.texture);
    expect(seen.packEntries).toContain(`assets/minecraft/textures/entity/player/${p.texture}.png`);
  });

  it("colours chat by who speaks, for the person only", () => {
    expect(chat).toContain("Onlooker: hi all");
    expect(onlookerChat.some((m) => /<Onlooker> hi all/.test(m))).toBe(true);
  });

  it("talks to one person: what is typed goes as a whisper, logged as one, until /all", () => {
    expect(seen.talking).toBeGreaterThan(0);
    const acts = events.filter((e) => e.agent === "Tester" && e.type === "action").map((e) => e.action as Record<string, unknown>);
    expect(acts).toContainEqual({ action: "whisper", player: "Tomas", text: "hello teacher" });
    expect(String(seen.allReply)).toMatch(/you talk to everyone again/);
    expect(seen.label).toBeGreaterThan(0);
  });

  it("lists only the campus's slash commands to the person, completes names, refuses the rest, and offers where the chat goes", () => {
    const shown = ["chat", "pay", "shop", "give", "study", "project", "startover", "goto", "role", "money", "eat", "msg", "tm", "all", "hud", "help"];
    expect((seen.commands as string[]).length).toBeGreaterThan(5);
    expect((seen.commands as string[]).filter((c) => !shown.includes(c))).toEqual([]);
    expect(seen.commands).toEqual(expect.arrayContaining(["chat", "pay", "goto"]));
    expect(seen.payNames).toContain("Tomas");
    expect(seen.unknown).toBeGreaterThan(0);
    expect(seen.switchLine).toBeGreaterThan(0);
  });

  it("draws the schedule and the profile in the top corners once the pack is taken, and keeps where the person put them", () => {
    expect(String(seen.panel)).toMatch(/Coins: /);
    expect(String(seen.panel)).toMatch(/Classroom 1/);
    expect(String(seen.rightReply)).toMatch(/Profile's right edge 300 px right of the centre \(205 at first\), saved/);
    expect(seen.saved).toEqual({ left: 205, right: 300 });
  });

  it("titles each period, counts it down in a boss bar and keeps a sidebar", () => {
    expect(titles.join(" | ")).toMatch(/Class/);
    expect(titles.join(" | ")).toMatch(/Go to classroom 1/);
    expect(titles.join(" | ")).toMatch(/Night/);
    expect(String(seen.bossBars)).toMatch(/Class/);
    expect(scores.some((p) => p.startsWith("scoreboard_display_objective"))).toBe(true);
    // A bot never takes the pack, so the period stays on the sidebar ("Now: ") instead of the panel.
    for (const line of ["Coins: ", "Now: ", "You are in: ", "Role: "]) expect(scores.join("\n")).toContain(line);
  });

  it("rings the passing bell before class ends, with the next period's title", () => {
    const bell = events.find((e) => e.type === "institution" && e.kind === "bell");
    expect(bell?.next).toBe("free");
    expect(titles.join(" | ")).toMatch(/Next: Free/);
    // Agents hear it; a person whose screen shows the panels does not get it in chat too.
    expect(onlookerChat.some((m) => /The bell rings: free starts in 10 seconds/.test(m))).toBe(true);
    expect(chat.some((m) => /The bell rings/.test(m))).toBe(false);
  });

  it("offers the schedule panel's pack, served by the plugin, and /hud hides the screen", () => {
    expect(packUrl).toMatch(/^http:\/\/localhost:\d+\/simkit-pack\.zip$/);
    expect(seen.pack).toBe(200);
    expect(String(seen.hudReply)).toMatch(/Screen hidden/);
  });

  it("draws the way on the floor while the compass is held, and not otherwise", () => {
    expect(seen.trailDust).toBeGreaterThan(20);
    expect(seen.dustWithoutCompass).toBe(0);
  });

  it("buys and pays through the menus, logged as typed commands are", () => {
    expect(windows).toEqual(expect.arrayContaining([expect.stringMatching(/Student book/), expect.stringMatching(/Shop/), expect.stringMatching(/Pay whom/), expect.stringMatching(/how much/), expect.stringMatching(/Where is/)]));
    const acts = events.filter((e) => e.agent === "Tester" && e.type === "action").map((e) => e.action as { action: string });
    expect(acts).toContainEqual({ action: "buy", item: "notes" });
    expect(acts).toContainEqual({ action: "pay", player: "Tomas", amount: 3 });
    const economy = JSON.parse(readFileSync(join(dir, "economy.json"), "utf8"));
    expect(economy.balances).toMatchObject({ Tester: 10 - 4 - 3, Tomas: 10 + 3 });
  });

  it("answers the role from the engine, and points the compass to the room picked", () => {
    expect(chat.some((m) => /Your role: student/.test(m))).toBe(true);
    expect(seen.compassAfter).not.toEqual(seen.compassBefore);
    expect(chat.some((m) => /Library: \d+ blocks away, floor \d+/.test(m))).toBe(true);
  });
});

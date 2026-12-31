/**
 * What a body can do in the open world beyond the campus's actions (docs/wild.md): explore, hunt, farm, build anywhere,
 * dig anywhere and sleep; and what it sees and feels there. Mineflayer and its pathfinder do the moving, the digging, the
 * choice of tool and the sleeping; this puts them together, and says what happened in words an agent can act on.
 */
import minecraftData from "minecraft-data";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Action } from "../../agent/actions.js";
import type { ActionResult } from "../../sim/run.js";
import { solidBlocksOnLine } from "../beacons.js";
import { COOKING, CROPS, FEED, LOOK_BLOCKS, LUCKY_DROPS, type Sight, burns, directionTo, feelings, hourWords, seesCell, sightsLine, step } from "../wild.js";
import { groundY } from "./grove.js";

type Block = NonNullable<ReturnType<Bot["blockAt"]>>;
type Entity = Bot["entities"][string];

/** What the body lends: its walks and its look around (src/world/minecraft/body.ts). */
export interface Legs {
  /** Walks to within range of a spot, for at most ms; whether it got there. */
  walk(p: { x: number; y: number; z: number }, range: number, ms: number): Promise<boolean>;
  /** The same, cutting a way through natural ground where there is none. */
  tunnel(p: { x: number; y: number; z: number }, range: number, ms: number): Promise<boolean>;
  /** Walks until it is that many blocks nearer to a spot, by whatever ground leads there, in the open or through caves too; whether it is. */
  nearer(p: { x: number; z: number }, by: number, ms: number, caves: boolean): Promise<boolean>;
  scan(match: (name: string) => boolean, radius: number, dy: number): Vec3[];
  /** Whether a body can stand with its feet there. */
  standable(p: Vec3): boolean;
  /** Whether it can see what stands there, from as near as people tell what another's hands do. */
  sees(p: Vec3): boolean;
  /** Whether the body is about something: an action other than waiting. */
  busy(): boolean;
  /** When the action now running must have answered (ms since the epoch). */
  endsAt(): number;
}

/** How far one makes out a creature: so near whatever stands between, and an animal so far over open land. Three went
 *  hungry with four pigs 52 blocks off, when 32 was all anyone saw (haiku-two-b, day 8, 2026-12-30). */
const NEAR_BLOCKS = 32, FAR_BLOCKS = 64;
/** How far above the feet one breathes. */
const HEAD = 1.6;
/** Home is worth mentioning from this far off. */
const HOME_FAR = 24;
/** How far above the ground a body standing right under a block breaks it. */
const REACH_UP = 7;
export const LANDMARK_BLOCKS = 40;
/** Looked for apart, so a forest does not hide the pond behind it. */
/** Rock and ground one looks for, told among the near blocks: with only ores named, eight people looked for stone for two
 *  days among the coal and iron it holds (2026-12-29). */
export const ROCK = /^(stone|cobblestone|gravel|clay)$/;
const LANDMARKS = [/_log$/, /^water$/, /^(lava|sugar_cane|sweet_berry_bush|pumpkin|melon|wheat|carrots|potatoes|beetroots|chest|furnace|crafting_table)$|_bed$/];
const WEAPONS = ["netherite_sword", "diamond_sword", "iron_sword", "stone_axe", "stone_sword", "wooden_sword", "iron_axe", "wooden_axe"];
/** With no more health than this left, one breaks off a fight. */
const FAINT = 7;
/** A full blow needs a moment after the last one: a sword's 0.6 s. */
const BLOW_MS = 650;
/** The server's word on what is left in the hand comes a moment after a block is placed. */
const SETTLE_MS = 200;
/** After so many starts toward an animal that led nowhere, there is no way to it. */
const NO_WAY = 5;
/** One explore walk is made in hops this long, each planned over ground already loaded. */
const HOP = 16;
/** What one leg may take: looking for its way (thinkTimeout, body.ts) and walking it. */
const LEG_MS = 14_000;
/** Underground a walk ends with this long to go, for cutting steps up: six people walked a day and a half to and fro in a cave
 *  under a hill on their way home, each time until no time was left to climb (haiku-4b, day 5, 2026-12-29). */
const CLIMB_MS = 20_000;
/** How much ground is looked over for a way round, where no leg leads straight on. */
const ROUND_CELLS = 5000;
/** A way round is walked in stretches of so many cells. */
const STRETCH = 12;
/** Fewer cells than this to walk to, and one is in a hole. */
const HOLE_CELLS = 40;
/** How much of a cave is looked over for a wall to climb. */
const CAVE_CELLS = 600;
/** When Minecraft lets one sleep, in ticks of the day; from dusk on one waits for it by the bed. */
const NIGHT = 12_541, NIGHT_IN_RAIN = 12_010, DUSK = 11_000;
/** How much ground is looked over for a way to what one gathers. */
const REACH_CELLS = 2500;
/** And to what has fallen near. */
const NEARBY_CELLS = 250;
/** How far one digs for ore in sight. */
const TUNNEL_BLOCKS = 20;
/** How long one keeps out of a cave climbed out of. */
const SHUN_MS = 300_000;
/** Ground rising on every side no further off than this makes a pit. */
const PIT_ACROSS = 12;
/** What one climbs out through: natural ground. Whatever anyone made stays whole. */
export const GROUND = /^(grass_block|dirt|coarse_dirt|podzol|mud|sand|red_sand|gravel|clay|stone|andesite|diorite|granite|calcite|sandstone|tuff|deepslate|dripstone_block|snow|snow_block|farmland)$|_(leaves|ore)$/;
/** This much ground over one's head, and one is underground rather than under a ledge. */
const UNDERGROUND = 4;
/** How far up a walk looks for ground over a spot, for each step it weighs. */
const ROOF_BLOCKS = 16;
/** Running takes a food point every ten seconds and walking next to none: with no more than this left, one walks. */
const SPARING = 12;
/** Hurt less than this is not told: hunger and healing nibble all the time. */
const HURT = 2;
const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
/** Actions that take one somewhere: they begin with getting out of the hole one is in. */
const GOES: ReadonlySet<Action["action"]> = new Set(["go_to", "go_to_player", "explore", "hunt", "plant", "collect", "give", "sleep"]);
const AROUND = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** Blocks a body swims in. What grows in water fills its block with it: Clara stood in tall seagrass and drowned (2026-12-29). */
export const WATER = /^(water|bubble_column|seagrass|tall_seagrass|kelp|kelp_plant)$/;
/** With no more breath than this (of 20, which last fifteen seconds) beyond what the way to the air takes, one makes for it,
 *  whatever one was at; with nothing to do, at once. */
const BREATH_TO_SPARE = 6;
/** How much water is looked through for a way up to it. */
const SWIM_CELLS = 4000;
/** What one piles up to stand on. */
const PILE = /^(dirt|cobblestone|cobbled_deepslate|andesite|diorite|granite|tuff|netherrack|stone)$/;
/** From one's eyes to the middle of a block one can still break. */
const ARM = 4.6;
/** The highest one piles up to. */
const PILE_UP = 10;
/** So many steps down that gave nothing of what one digs for, and one stops. */
const VAIN_STEPS = 4;
/** Through no more ground than this one digs to somebody or something close by. */
const CUT_THROUGH = 12;
/** From no further than this to the side one drops a thing down to somebody. */
const DROP_ACROSS = 3;
/** A monster this near is the one that struck. */
const STRUCK_BLOCKS = 5;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Whether a block is the head of a bed, and nobody lies in it. */
export function bedHead(b: Block): "free" | "taken" | undefined {
  const p = b.getProperties() as { part?: string; occupied?: boolean | string };
  return !b.name.endsWith("_bed") || p.part !== "head" ? undefined : String(p.occupied) === "true" ? "taken" : "free";
}

/** Where home is, and the world's age when one last woke and was last spoken to. Told anew each morning that home was where they
 *  stood, six people took the cave they had slept in for their shelter and dug for its chest (haiku-4b, 2026-12-29). */
export interface Rest { home?: { x: number; y: number; z: number; slept: boolean }; woke?: number; spoken?: number }

export class Wild {
  private mc: ReturnType<typeof minecraftData>;
  /** The world's age when the body last woke (or arrived rested). */
  private woke?: number;
  /** Where it last slept, or came to when it arrived: what one finds the way back to. */
  private home?: { at: Vec3; slept: boolean };
  /** The world's age when someone last spoke to it. */
  private spoken?: number;

  /** What a life keeps from one run to the next of where it last slept, when, and when it was last spoken to. */
  keeps(): Rest {
    return { ...(this.home ? { home: { x: this.home.at.x, y: this.home.at.y, z: this.home.at.z, slept: this.home.slept } } : {}), ...(this.woke !== undefined ? { woke: this.woke } : {}), ...(this.spoken !== undefined ? { spoken: this.spoken } : {}) };
  }
  recall(r: Rest): void {
    if (r.home) this.home = { at: new Vec3(r.home.x, r.home.y, r.home.z), slept: r.home.slept };
    this.woke = r.woke;
    this.spoken = r.spoken;
  }

  constructor(private bot: Bot, private legs: Legs) {
    this.mc = minecraftData(bot.version);
    bot.on("wake", () => { this.woke = bot.time.age; this.home = { at: bot.entity.position.clone(), slept: true }; });
    bot.on("physicsTick", () => this.float());
    let health = bot.health ?? 20;
    bot.on("health", () => {
      if (bot.health < health) this.harmed(health - bot.health);
      health = bot.health;
      if (bot.pathfinder.movements) bot.pathfinder.movements.allowSprinting = bot.food > SPARING;
    });
  }

  /** What hurt it since it last looked, and how much. */
  private harm = new Map<string, number>();
  private harmed(by: number): void {
    const b = this.bot, p = b.entity.position, at = (up: number) => b.blockAt(p.offset(0, up, 0))?.name;
    const why = at(-0.5) === "magma_block" ? "the ground under your feet is burning hot"
      : at(0) === "lava" || at(1) === "lava" ? "you were in lava"
      : this.wet(HEAD) ? "you could not breathe"
      : this.stifled() ?? (b.food <= 0 ? undefined : this.recoil() ?? "by a blow or a fall");
    if (why) this.harm.set(why, (this.harm.get(why) ?? 0) + by);
  }
  /**
   * With its head in a block it breaks out, as anyone would without deciding to: a tree grew round Pau, who stood talking beside the
   * chest, felt "something" hit them and was dead in ten seconds (haiku-few-3, day 5, 2026-12-31). What stifled it, in words.
   */
  private stifled(): string | undefined {
    const b = this.bot, round = b.blockAt(b.entity.position.offset(0, HEAD, 0));
    if (round?.boundingBox !== "block" || b.isSleeping) return undefined;
    if (!this.legs.busy() && !b.targetDigBlock) void this.breakFree();
    return `by ${round.name} that closed round your head and stifled you`;
  }
  /**
   * Struck by a monster with nothing in hand to do, it runs, as anyone would without deciding to: Marc kept the watch, and
   * died in the five seconds a mind takes to answer (haiku-monsters, 2026-12-29). What struck it, in words.
   */
  private recoil(): string | undefined {
    const b = this.bot, me = b.entity.position, foe = this.creatures(["Hostile mobs"]).find((e) => e.position.distanceTo(me) <= STRUCK_BLOCKS);
    if (!foe) return undefined;
    if (this.legs.busy() || b.isSleeping) return `by a ${foe.name}`;
    if (!this.running) {
      const d = Math.max(0.1, Math.hypot(me.x - foe.position.x, me.z - foe.position.z)), away = { x: me.x + ((me.x - foe.position.x) / d) * 16, z: me.z + ((me.z - foe.position.z) / d) * 16 };
      this.running = true;
      void this.legs.nearer(away, 12, 5000, true).finally(() => { this.running = false; });
    }
    return `by a ${foe.name}, and you ran from it before you could think`;
  }
  private running = false;

  /** Waits, until something struck it or a monster came in sight. */
  async wait(seconds: number): Promise<ActionResult> {
    const from = Date.now(), health = this.bot.health, near = () => this.creatures(["Hostile mobs"]).filter((e) => this.legs.sees(e.position)), known = new Set(near().map((e) => e.id));
    while (Date.now() - from < seconds * 1000) {
      await sleep(Math.min(250, seconds * 1000 - (Date.now() - from)));
      const waited = `you waited ${Math.round((Date.now() - from) / 1000)} s`, came = near().find((e) => !known.has(e.id));
      if (came) return { ok: true, message: `${waited}, until a ${came.name} came: it is ${Math.round(came.position.distanceTo(this.bot.entity.position))} blocks ${directionTo(this.bot.entity.position, came.position)}` };
      if (this.bot.health <= health - HURT) return { ok: true, message: `${waited}, until you were hurt` };
    }
    return { ok: true, message: `you waited ${seconds} s` };
  }

  private hurtBy(): string | undefined {
    const all = [...this.harm].filter(([, n]) => n >= HURT).map(([why]) => why);
    this.harm.clear();
    return all.join(", ") || undefined;
  }

  /** Whether a spot this far above its feet is in water. */
  private wet(up: number): boolean { return this.watery(this.bot.entity.position.offset(0, up, 0)); }
  private watery(p: Vec3): boolean { return WATER.test(this.bot.blockAt(p)?.name ?? ""); }
  /** Whether one swims there rather than stands: digging from the water takes twenty-five times as long, and what falls floats off. */
  private deep(p: Vec3): boolean { return this.watery(p) && (this.watery(p.offset(0, 1, 0)) || this.bot.blockAt(p.offset(0, -1, 0))?.boundingBox !== "block"); }
  /** Over magma water falls in bubbles, and drags down whoever is in it. */
  private inBubbles(up: number): boolean { return this.bot.blockAt(this.bot.entity.position.offset(0, up, 0))?.name === "bubble_column"; }

  private floating = false;
  /**
   * Standing in deep water it treads water, as anyone would without deciding to: a body left alone sinks, and six of the
   * eight founders drowned talking in the river (2026-12-28). A walk swims by itself (mineflayer-pathfinder).
   */
  private float(): void {
    if (this.surface()) return;
    if (this.bot.pathfinder.isMoving()) { this.floating = false; return; }
    const deep = this.wet(1), dragged = this.inBubbles(0) || this.inBubbles(1);
    if (deep || this.floating) this.bot.setControlState("jump", deep);
    // No stroke is strong enough to rise in falling bubbles: one gets out of them sideways.
    if (dragged) {
      const me = this.bot.entity.position, out = this.outOfBubbles();
      if (out) void this.bot.look(Math.atan2(me.x - out.x, me.z - out.z), 0, true);
    }
    if (dragged || this.dragged) this.bot.setControlState("forward", dragged);
    this.dragged = dragged;
    this.floating = deep;
  }
  private dragged = false;

  /**
   * Out of breath, it drops what it is at and swims the shortest way to where it can breathe. Vera, digging for coal in a
   * flooded hollow under rock, trod water against its roof until drowned (haiku-3-clara5, 2026-12-29). Whether it is at it.
   */
  private surface(): boolean {
    const b = this.bot, me = b.entity.position;
    if (!this.toAir) {
      if (!this.wet(HEAD) || Date.now() < this.noAirUntil) return false;
      const way = this.wayToAir(), idle = !this.legs.busy() && !b.pathfinder.isMoving();
      if (!way || (!(idle && way.length > 2) && (b.oxygenLevel ?? 20) > way.length + BREATH_TO_SPARE)) { this.noAirUntil = Date.now() + 1000; return false; }
      this.toAir = way;
      b.pathfinder.setGoal(null);
      b.stopDigging();
    }
    if (!this.wet(HEAD)) { this.toAir = undefined; b.clearControlStates(); return false; }
    while (this.toAir.length > 1 && this.toAir[0].offset(0.5, 0, 0.5).distanceTo(me) < 0.6) this.toAir.shift();
    const to = this.toAir[0].offset(0.5, 0, 0.5), flat = Math.hypot(to.x - me.x, to.z - me.z);
    if (b.pathfinder.goal) b.pathfinder.setGoal(null);
    if (flat > 0.15) void b.look(Math.atan2(me.x - to.x, me.z - to.z), 0, true);
    b.setControlState("forward", flat > 0.15);
    b.setControlState("jump", to.y > me.y - 0.2);
    if (Date.now() > this.noAirUntil) { this.noAirUntil = Date.now() + 2000; this.toAir = this.wayToAir(); }
    return !!this.toAir;
  }
  private toAir?: Vec3[];
  private noAirUntil = 0;

  /** The cells to swim through to the nearest one with air at head height. */
  private wayToAir(): Vec3[] | undefined {
    const b = this.bot, start = b.entity.position.offset(0, 0.2, 0).floored(), from = new Map<string, Vec3 | undefined>([[`${start}`, undefined]]), todo = [start];
    const free = (q: Vec3) => { const x = b.blockAt(q); return x?.boundingBox === "empty" && x.name !== "lava"; };
    for (let i = 0; i < todo.length && todo.length < SWIM_CELLS; i++) {
      const p = todo[i];
      if (free(p.offset(0, 1, 0)) && !this.watery(p.offset(0, 1, 0))) {
        const way: Vec3[] = [];
        for (let q: Vec3 | undefined = p; q; q = from.get(`${q}`)) way.unshift(q);
        return way;
      }
      for (const [x, y, z] of AROUND) {
        const q = p.offset(x, y, z);
        if (from.has(`${q}`) || !this.watery(q) || !free(q) || !free(q.offset(0, 1, 0))) continue;
        from.set(`${q}`, p);
        todo.push(q);
      }
    }
    return undefined;
  }

  /** The middle of the nearest spot beside falling bubbles where a body fits. */
  private outOfBubbles(): Vec3 | undefined {
    const me = this.bot.entity.position.offset(0, 0.2, 0).floored(), out: Vec3[] = [];
    for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) {
      const p = me.offset(x, 0, z), fits = (q: Vec3) => { const b = this.bot.blockAt(q); return b?.boundingBox === "empty" && b.name !== "bubble_column" && b.name !== "lava"; };
      if (fits(p) && fits(p.offset(0, 1, 0))) out.push(p.offset(0.5, 0, 0.5));
    }
    return out.sort((p, q) => p.distanceTo(this.bot.entity.position) - q.distanceTo(this.bot.entity.position))[0];
  }

  // ---- What it perceives ----

  /** Someone spoke to it. */
  talked(): void { this.spoken = this.bot.time.age; }

  feel(): string {
    this.woke ??= this.bot.time.age;
    this.spoken ??= this.bot.time.age;
    const others = Object.keys(this.bot.players).length > 1;
    const hurtBy = this.hurtBy();
    return feelings({ breathless: this.wet(HEAD), ...(hurtBy ? { hurtBy } : {}), ...(others ? { silent: this.bot.time.age - this.spoken } : {}), food: this.bot.food, health: this.bot.health, awake: this.bot.time.age - this.woke });
  }

  /** The World lines: the hour, the land, the animals and landmarks in sight, and which blocks near are too hard for what one holds. */
  around(near: readonly string[]): string[] {
    const b = this.bot, me = b.entity.position;
    const at = (name: string, p: Vec3): Sight => ({ name, distance: p.distanceTo(me), direction: directionTo(me, p) });
    const animals = this.animals().map((e) => at(e.name!, e.position));
    const monsters = this.creatures(["Hostile mobs"]).map((e) => at(e.name!, e.position));
    const nearest = new Map<string, Sight>();
    for (const like of LANDMARKS) for (const p of b.findBlocks({ matching: this.mc.blocksArray.filter((x) => like.test(x.name)).map((x) => x.id), maxDistance: LANDMARK_BLOCKS, count: 48 })) {
      const s = at(b.blockAt(p)!.name, p);
      if (s.distance < (nearest.get(s.name)?.distance ?? Infinity)) nearest.set(s.name, s);
    }
    const hard = near.filter((n) => { try { this.canGather([n]); return false; } catch { return true; } });
    this.home ??= { at: me.clone(), slept: false };
    const under = this.depth(), biome = b.blockAt(me)?.biome?.id, land = biome === undefined ? undefined : this.mc.biomes[biome]?.name;
    const floor = b.blockAt(me.offset(0, -0.5, 0));
    return [
      `it is ${hourWords(b.time.timeOfDay)}${b.isRaining ? ", and it rains" : ""}`,
      ...(under ? [`you are underground: the open sky is ${under} blocks above you`] : land ? [`you are in ${land.replaceAll("_", " ")} land`] : []),
      ...(this.reachable().length < HOLE_CELLS ? [`you are in a hole with no way out on foot: setting off anywhere (go_to, explore) cuts steps up out of it${this.hasPick() ? "" : ", slowly with bare hands, some eight seconds a stone"}`] : []),
      ...(floor?.boundingBox === "block" ? [`you stand on ${floor.name}`] : []),
      ...(monsters.length ? [`danger: ${sightsLine(monsters)}`] : []),
      ...(this.home.at.distanceTo(me) > HOME_FAR ? [this.wayHome()] : []),
      `animals in sight: ${sightsLine(animals) || "none"}`,
      `you can also see: ${sightsLine([...nearest.values()].sort((x, y) => x.distance - y.distance)) || "nothing of note"}`,
      ...(hard.length ? [`slow to break with what you hold, and giving nothing: ${hard.join(", ")}`] : []),
    ];
  }

  /** Where home lies, in words. */
  private wayHome(): string {
    const { at, slept } = this.home!, me = this.bot.entity.position;
    return `${slept ? "the bed you last slept in" : "the place you first came to"} is ${Math.round(at.distanceTo(me))} blocks ${directionTo(me, at)}, at ${Math.round(at.x)} ${Math.round(at.y)} ${Math.round(at.z)}`;
  }

  /** Whether a block shows: a face of it open to the air. Ore inside the rock is not seen. */
  shows(p: Vec3): boolean {
    return AROUND.some(([x, y, z]) => this.bot.blockAt(p.offset(x, y, z))?.boundingBox === "empty");
  }

  private animals(kind?: string): Entity[] { return this.creatures(["Passive mobs"], kind); }

  private makesOut(e: Entity): boolean {
    const b = this.bot, eye = b.entity.position.offset(0, HEAD, 0), far = e.position.distanceTo(b.entity.position);
    return far <= NEAR_BLOCKS || (e.kind === "Passive mobs" && far <= FAR_BLOCKS && solidBlocksOnLine(eye, e.position.offset(0, e.height, 0), (x, y, z) => b.blockAt(new Vec3(x, y, z))?.boundingBox === "block") === 0);
  }

  private creatures(kinds: readonly string[], kind?: string): Entity[] {
    const me = this.bot.entity.position;
    return Object.values(this.bot.entities)
      .filter((e) => kinds.includes(e.kind ?? "") && e.name !== "villager" && e.name !== "bat" && (kind ? e.name === kind : true) && this.makesOut(e))
      .sort((x, y) => x.position.distanceTo(me) - y.position.distanceTo(me));
  }

  // ---- Gathering, lent to the body's collect and smelt ----

  /** The blocks that give an item, and a block's own name: any of Minecraft's, not the grounds' alone. */
  kinds(what: string): string[] {
    const item = this.mc.itemsByName[what], own = this.mc.blocksByName[what] ? [what] : [];
    const giving = item ? this.mc.blocksArray.filter((b) => (b.drops ?? []).some((d) => d === item.id)).map((b) => b.name) : [];
    return [...new Set([...own, ...giving, ...(LUCKY_DROPS[what] ?? [])])];
  }

  /** Every item a block may give. */
  drops(block: string): string[] {
    const known = (this.mc.blocksByName[block]?.drops ?? []).flatMap((d) => (typeof d === "number" ? this.mc.items[d]?.name ?? [] : []));
    return [...new Set([...known, ...Object.keys(LUCKY_DROPS).filter((i) => LUCKY_DROPS[i].includes(block))])];
  }

  /** Whether one can get at a block from the ground below it: the upper logs of a tall trunk are out of reach. */
  inReach(p: Vec3): boolean {
    for (let y = p.y - 1; y >= p.y - REACH_UP; y--) {
      const b = this.bot.blockAt(new Vec3(p.x, y, p.z));
      if (b?.boundingBox === "block" && !/_(log|leaves)$/.test(b.name)) return true;
    }
    return !/_log$/.test(this.bot.blockAt(p)?.name ?? "");
  }

  /**
   * Which of these blocks one can walk up to and break, and from where: first those whose drop falls at one's feet, then by
   * the walk. The nearest as the crow flies lay in a cave below, and what was broken at arm's length fell where nobody fits:
   * 12 of 17 tries for stone and coal came to nothing (haiku-2, day 3, 2026-12-29).
   */
  gettable(found: readonly Vec3[]): { at: Vec3; from: Vec3; atFeet: boolean }[] {
    const cells = this.reachable(REACH_CELLS).filter((c) => !this.deep(c)), walk = new Map(cells.map((c, i) => [`${c}`, i]));
    return found.slice(0, 200).flatMap((at) => {
      let best: number | undefined, feet = false;
      for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) for (let y = -5; y <= 2; y++) {
        const c = at.offset(x, y, z), i = walk.get(`${c}`), falls = y <= 0 && Math.abs(x) <= 1 && Math.abs(z) <= 1;
        if (i === undefined || c.offset(0.5, HEAD, 0.5).distanceTo(at.offset(0.5, 0.5, 0.5)) > (x || z ? 3.8 : ARM) || (feet && !falls)) continue;
        if (best === undefined || i < best || (falls && !feet)) { best = i; feet = falls; }
      }
      return best === undefined ? [] : [{ at, from: cells[best], walk: best, atFeet: feet }];
    }).sort((p, q) => Number(q.atFeet) - Number(p.atFeet) || p.walk - q.walk);
  }

  /** Whether it is the kind of thing one digs down for where one stands: rock and soil, not ore, which one has to find. */
  underfoot(kinds: readonly string[]): boolean { return kinds.some((k) => GROUND.test(k) && !/_(ore|leaves)$/.test(k)); }

  /**
   * Digs steps down, away from beds and chests, until it holds n more of what these blocks give, its time is up or a few steps
   * gave none; how many it got. The way back up is the steps. Not on down a cave, nor through what gives nothing to what it
   * holds: after a little gravel Joan was taken eighteen blocks down through stone with bare hands, and sat there for two
   * days (haiku-two-c, 2026-12-30).
   */
  async digDown(kinds: readonly string[], n: number): Promise<number> {
    const b = this.bot, drops = kinds.flatMap((k) => this.drops(k)), count = () => Object.entries(this.held()).reduce((s, [i, c]) => s + (drops.includes(i) ? c : 0), 0);
    const before = count(), homes = this.legs.scan((x) => /_bed$|^(chest|furnace|crafting_table)$/.test(x), 24, 6);
    const gives = (q: Vec3) => { try { this.canGather([b.blockAt(q)!.name]); return true; } catch { return false; } };
    const down = (p: Vec3) => this.stepsFrom(p, -1).find((s) => s.digs > 0 && s.cut.every((q) => b.blockAt(q)?.boundingBox !== "block" || gives(q)));
    const start = this.reachable(REACH_CELLS).find((p) => homes.every((h) => h.distanceTo(p) >= 7) && down(p));
    if (!start || !(await this.legs.walk(start, 0, Math.min(this.left() - 5000, 15_000)))) return 0;
    for (let vain = 0, had = before; count() - before < n && vain < VAIN_STEPS && this.left() > 5000 && (await this.stepOnto(down(b.entity.position.offset(0, 0.2, 0).floored()))); vain = count() > had ? 0 : vain + 1, had = count()) await sleep(300);
    return count() - before;
  }

  /**
   * Digs a way to ore that shows but that no walk leads to, takes it and picks it up, nearest first, until it has n; how many
   * blocks it broke. Five people stood for a day beside coal and copper told "only by digging" (haiku-3, day 3, 2026-12-29).
   */
  async digTo(found: readonly Vec3[], n: number): Promise<number> {
    const b = this.bot, far = (p: Vec3) => p.distanceTo(b.entity.position);
    let got = 0;
    for (const at of [...found].filter((p) => far(p) <= TUNNEL_BLOCKS).sort((p, q) => far(p) - far(q))) {
      if (got >= n || this.left() < 13_000) break;
      const block = b.blockAt(at);
      if (!block || block.boundingBox !== "block") continue;
      if (!b.canDigBlock(block)) await this.legs.tunnel(at, 2, Math.min(this.left() - 10_000, 20_000));
      if (this.deep(b.entity.position)) break;
      if (!b.canDigBlock(block)) continue;
      await this.tool(block);
      await b.dig(block, true);
      got++;
      await this.pickUp(at);
    }
    return got;
  }

  /** How far a crop has grown, in words. */
  grown(p: Vec3): string {
    const b = this.bot.blockAt(p), crop = Object.values(CROPS).find((c) => c.block === b?.name), share = crop ? Number(b!.getProperties().age) / crop.ripe : 1;
    return share < 0.25 ? "hardly" : share < 0.6 ? "half" : "nearly";
  }

  /** A crop still growing is left alone. */
  ripe(p: Vec3): boolean {
    const b = this.bot.blockAt(p), crop = Object.values(CROPS).find((c) => c.block === b?.name);
    return !crop || Number(b!.getProperties().age) >= crop.ripe;
  }

  /** Takes the best tool one holds for a block in hand; throws when the block gives nothing without a better one. */
  async tool(block: Block): Promise<void> {
    const best = this.bot.pathfinder.bestHarvestTool(block);
    if (best) await this.bot.equip(best, "hand");
    if (!block.canHarvest(this.bot.heldItem?.type ?? null)) throw new Error(this.needs(block.name));
  }

  /** Throws when none of these blocks gives anything to what one holds. */
  canGather(kinds: readonly string[]): void {
    const held = this.bot.inventory.items().map((i) => i.type);
    const tools = kinds.map((k) => this.mc.blocksByName[k]?.harvestTools);
    if (kinds.length && tools.every((t) => t && !held.some((h) => t[h]))) throw new Error(this.needs(kinds[0]));
  }

  /** Whether one can cut through rock at a walk's pace: with bare hands a single block takes eight seconds. */
  hasPick(): boolean { try { this.canGather(["stone"]); return true; } catch { return false; } }

  private needs(block: string): string {
    const all = Object.keys(this.mc.blocksByName[block].harvestTools ?? {}).map((id) => this.mc.items[Number(id)]?.name ?? "");
    const ladder = ["wooden", "stone", "iron", "diamond"].flatMap((m) => all.filter((n) => n.startsWith(`${m}_`)));
    return `${block} gives nothing without the right tool: you need a ${ladder[0] ?? "better tool"}${ladder.length > 1 ? " or better" : ""}`;
  }

  /** What a furnace makes of an item. */
  cooked(raw: string): string | undefined { const what = raw.replace(/^(iron|copper|gold)_ore$/, "raw_$1"); return Object.keys(COOKING).find((k) => COOKING[k] === what); }

  /** What is put in a furnace for an item, when it is one of the open world's. */
  rawFor(item: string): string | undefined { return COOKING[item]; }

  /** Puts fuel for n items into a furnace that has none: of what one holds, what burns longest. */
  async stoke(furnace: Awaited<ReturnType<Bot["openFurnace"]>>, n: number): Promise<void> {
    if (furnace.fuelItem()) return;
    const held = this.bot.inventory.items().filter((i) => burns(i.name)).sort((a, b) => burns(b.name)! - burns(a.name)!)[0];
    if (!held) throw new Error("you have nothing to burn: a furnace takes coal, charcoal, logs or planks");
    await furnace.putFuel(held.type, null, Math.min(held.count, Math.ceil(n / burns(held.name)!)));
  }

  // ---- Holes ----

  /** Where one can get on foot from here, up to so many cells, nearest first: steps of one up, and drops of three. `from` is
   *  told which cell each was come to from. */
  private reachable(most = HOLE_CELLS, from?: Map<Vec3, Vec3>): Vec3[] {
    const seen = new Set<string>(), feet = this.bot.entity.position.offset(0, 0.2, 0).floored();
    // Treading water with the head out of it, one is at its top.
    const start = this.watery(feet.offset(0, 1, 0)) && !this.wet(HEAD) ? feet.offset(0, 1, 0) : feet, todo = [start], diving = this.watery(start.offset(0, 1, 0));
    seen.add(`${start}`);
    for (let i = 0; i < todo.length && todo.length < most; i++) {
      const p = todo[i];
      const roof = this.bot.blockAt(p.offset(0, 2, 0))?.boundingBox !== "empty";
      for (const [x, z] of SIDES) for (const y of roof ? [0, -1, -2, -3] : [1, 0, -1, -2, -3]) {
        const q = p.offset(x, y, z);
        if (y < 0 && this.bot.blockAt(p.offset(x, 1, z))?.boundingBox !== "empty") break;
        // Along the top of the water, not under it: Ines was sent from wall to wall of a drowned cave.
        // And only where there is room for a head over it: five people stood a day in a well over a drowned passage, held to be
        // free to walk (haiku-3, day 7, 2026-12-29).
        if (!this.legs.standable(q) && !(this.watery(q) && this.bot.blockAt(q.offset(0, 1, 0))?.boundingBox === "empty") || !diving && this.watery(q.offset(0, 1, 0))) continue;
        if (!seen.has(`${q}`) && !this.shuns(q)) { seen.add(`${q}`); todo.push(q); from?.set(q, p); }
        break;
      }
    }
    return todo;
  }

  /**
   * Breaks away what grew or fell where one stands, and names it. The server puts back whoever jumps with their head in a block:
   * a tree Rosa planted grew round Nuria, who starved two days on the spot, every walk "out of time" (haiku-two-c, days 8 and 9, 2026-12-30).
   */
  breakFree(): Promise<string | undefined> {
    return this.freeing ??= this.breakAway().finally(() => { this.freeing = undefined; });
  }
  private freeing?: Promise<string | undefined>;
  private async breakAway(): Promise<string | undefined> {
    const b = this.bot, broke = new Set<string>();
    if (b.isSleeping) return undefined;
    const p = b.entity.position, half = 0.3 - 1e-3, tall = 1.8 - 1e-3;
    // The head first: it is what stifles.
    for (let y = Math.floor(p.y + tall); y >= Math.floor(p.y + 1e-3); y--) for (let x = Math.floor(p.x - half); x <= Math.floor(p.x + half); x++) for (let z = Math.floor(p.z - half); z <= Math.floor(p.z + half); z++) {
      const block = b.blockAt(new Vec3(x, y, z));
      if (!block || !(GROUND.test(block.name) || block.name.endsWith("_log"))) continue;
      const within = (block.shapes as number[][]).some(([x0, y0, z0, x1, y1, z1]) => x + x0 < p.x + half && x + x1 > p.x - half && y + y0 < p.y + tall && y + y1 > p.y + 1e-3 && z + z0 < p.z + half && z + z1 > p.z - half);
      if (!within) continue;
      try { await b.dig(block, true); broke.add(block.name); } catch { /* the action says how far it came */ }
    }
    return broke.size ? [...broke].join(" and ") : undefined;
  }

  /**
   * Before an action that goes somewhere: out of a hole one cannot walk out of, by cutting steps up through natural ground.
   * The pathfinder could dig its own way, but over open land its search among everything it might dig did not end in 20 s
   * (2026-12-28). Whether it climbed; where there is no ground to cut, it stays for the action to say so.
   */
  async outOfHole(a: Action): Promise<boolean> {
    if (!GOES.has(a.action) || this.bot.isSleeping) return false;
    // Under water one makes for the air first, as anyone would: Nuria set out for home from under a cave's roof until drowned
    // (haiku-3, day 6, 2026-12-29).
    if (this.wet(HEAD)) {
      this.toAir = this.wayToAir();
      for (let i = 0; i < 120 && this.wet(HEAD); i++) await sleep(100);
    }
    if ((a.action === "give" || a.action === "go_to_player") && this.canWalkTo(a.player)) return false;
    // Whoever is close by is dug to (cutTo), not climbed away from.
    if ((a.action === "give" || a.action === "go_to_player") && this.closeBy(this.bot.players[a.player]?.entity?.position)) return false;
    if (this.climbing && this.shutIn(1)) { await this.climb(); return !this.shutIn(1); }
    if (this.reachable().length >= HOLE_CELLS) return false;
    let climbed = false;
    while (this.left() > 5000 && this.reachable().length < HOLE_CELLS) {
      if (!(await this.stepUp() || await this.stepAside())) break;
      climbed = true;
    }
    return climbed && this.reachable().length >= HOLE_CELLS;
  }

  /** Whether one can walk to someone from where one stands, a hole or a cave as it may be: Marc, a loaf in hand for Vera who
   *  starved four blocks away, climbed off toward the sky each time he gave it (haiku-4b, day 3, 2026-12-29). */
  canWalkTo(name: string): boolean {
    const p = this.bot.players[name]?.entity?.position;
    return !!p && this.reachable(CAVE_CELLS).some((c) => c.offset(0.5, 0, 0.5).distanceTo(p) <= 2 && this.facing(p, c.offset(0.5, 0, 0.5)));
  }

  /** Whether nothing solid stands between one's eyes and somebody's body: through a wall one hands nothing over. */
  facing(p: Vec3, from = this.bot.entity.position): boolean {
    return solidBlocksOnLine(from.offset(0, HEAD, 0), p.offset(0, 1, 0), (x, y, z) => this.bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block") === 0;
  }

  private closeBy(p: Vec3 | undefined): boolean { return !!p && p.distanceTo(this.bot.entity.position) <= CUT_THROUGH; }

  /**
   * Where no walk leads to a spot close by, digs a way there through natural ground, by hand if need be, in the time left. Rosa
   * and Nuria stood three blocks from Joan with bread and a pickaxe and were told 48 times that they could not get within reach,
   * until Joan starved (haiku-two-c, days 3 and 4, 2026-12-30).
   */
  async cutTo(p: Vec3, range: number): Promise<boolean> {
    return this.closeBy(p) && this.left() > 3000 && this.legs.tunnel(p.floored(), range, this.left() - 1000);
  }

  /** The solid blocks on the straight line from one's eyes to a spot, in words: what to dig to get there. */
  between(p: Vec3): string {
    if (!this.closeBy(p)) return "";
    const b = this.bot, seen = new Map<string, string>();
    solidBlocksOnLine(b.entity.position.offset(0, HEAD, 0), p, (x, y, z) => {
      const at = b.blockAt(new Vec3(x, y, z)), solid = at?.boundingBox === "block";
      if (solid) seen.set(`${x} ${y} ${z}`, at.name);
      return solid;
    });
    return seen.size ? `; between you lie ${[...seen].slice(0, 6).map(([at, name]) => `${name} at ${at}`).join(", ")}` : "";
  }

  /** Cuts one step up on the side that takes the least digging, and stands on it; without a pick, out of an open shaft on a pile. */
  private async stepUp(): Promise<boolean> {
    if (!this.hasPick() && (await this.pileOut())) return true;
    return this.stepOnto(this.stepsFrom(this.bot.entity.position.offset(0, 0.2, 0).floored(), 1)[0]);
  }

  /** Where the sides have room for the feet and a block at the head, no step up can be cut: clears one such block and stands
   *  there. Rosa and Nuria sat a night on such a ledge of a ravine, every walk home ending at once (haiku-two-d, day 12, 2026-12-30). */
  private async stepAside(): Promise<boolean> { return this.stepOnto(this.lowSides(this.bot.entity.position.offset(0, 0.2, 0).floored())[0]); }
  private lowSides(p: Vec3): { to: Vec3; cut: Vec3[] }[] { return this.stepsFrom(p, 0).filter((s) => s.digs === 1 && this.bot.blockAt(s.to)?.boundingBox === "empty"); }

  /** Out of a shaft open over one's head, on a pile of what one holds, where that is enough to reach a way out at its side. */
  private async pileOut(): Promise<boolean> {
    const b = this.bot, feet = b.entity.position.offset(0, 0.2, 0).floored(), empty = (q: Vec3) => b.blockAt(q)?.boundingBox === "empty";
    const stock = b.inventory.items().filter((i) => PILE.test(i.name)).reduce((s, i) => s + i.count, 0);
    for (let up = 1; up <= Math.min(stock, PILE_UP) && empty(feet.offset(0, up + 1, 0)); up++) {
      const out = SIDES.map(([x, z]) => feet.offset(x, up, z)).find((q) => this.legs.standable(q));
      if (!out) continue;
      await this.centre(feet);
      for (let i = 0; i < up; i++) if (this.left() < 2000 || !(await this.pileUp())) return i > 0;
      return this.legs.walk(out, 0, 4000);
    }
    return false;
  }

  /** Cuts a step free and stands on it. */
  private async stepOnto(way: { to: Vec3; cut: Vec3[] } | undefined): Promise<boolean> {
    const b = this.bot;
    if (!way) return false;
    // Sand and gravel fall into what was cut: each is looked at again until it stays clear.
    for (const q of way.cut) for (let i = 0; i < 6 && b.blockAt(q)?.boundingBox === "block" && this.left() > 1500; i++) {
      const block = b.blockAt(q)!;
      await this.tool(block).catch(() => undefined);
      await b.dig(block, true);
      await sleep(150);
    }
    if (await this.legs.walk(way.to, 0, 4000)) return true;
    return this.watery(b.entity.position) && this.scramble(way.to);
  }

  /** Out of the water onto a ledge, which the pathfinder holds to be too high from deep water. */
  private async scramble(to: Vec3): Promise<boolean> {
    const b = this.bot, on = () => b.entity.onGround && b.entity.position.offset(0, 0.2, 0).floored().equals(to);
    await b.lookAt(to.offset(0.5, HEAD, 0.5), true);
    b.setControlState("forward", true);
    b.setControlState("jump", true);
    for (let i = 0; i < 30 && !on(); i++) await sleep(50);
    b.clearControlStates();
    return on();
  }

  /** The steps up (1), on the level (0) or down (-1) that can be cut from a cell, the least digging first. */
  private stepsFrom(p: Vec3, up: 1 | 0 | -1): { to: Vec3; cut: Vec3[]; digs: number }[] {
    const b = this.bot;
    const solid = (q: Vec3) => b.blockAt(q)?.boundingBox === "block";
    // Water let into a dry hole drowns whoever is in it; one already standing in it loses nothing.
    const wet = (q: Vec3) => AROUND.some(([x, y, z]) => { const n = q.offset(x, y, z); return b.blockAt(n)?.name === "lava" || (this.watery(n) && !this.watery(p)); });
    return SIDES.flatMap(([x, z]) => {
      const cut = up > 0 ? [p.offset(0, 2, 0), p.offset(x, 2, z), p.offset(x, 1, z)] : [p.offset(x, 1, z), p.offset(x, 0, z), ...(up < 0 ? [p.offset(x, -1, z)] : [])], todo = cut.filter(solid);
      if (!solid(p.offset(x, up - 1, z)) || todo.some((q) => !GROUND.test(b.blockAt(q)!.name) || wet(q))) return [];
      return [{ to: p.offset(x, up, z), cut, digs: todo.length }];
    // Of steps up that cost the same, the one with the least hill over it: Ines climbed 17 blocks inside a slope that rose with them.
    }).map((s) => ({ ...s, over: up > 0 ? this.depth(s.to) : 0 })).sort((m, n) => m.digs - n.digs || m.over - n.over);
  }

  /** How much ground lies between one's head and the open sky; 0 in the open, under a tree, a roof or a ledge. */
  private depth(feet = this.bot.entity.position.offset(0, 0.2, 0).floored(), high = 120): number {
    const b = this.bot;
    let first: string | undefined, top = 0;
    for (let up = 2; up <= high; up++) {
      const at = b.blockAt(feet.offset(0, up, 0));
      if (at?.boundingBox !== "block" || /_(leaves|log)$/.test(at.name)) continue;
      first ??= at.name;
      top = up;
    }
    return first && GROUND.test(first) && top >= UNDERGROUND ? top : 0;
  }

  /** Whether a spot lies under the ground, as in a cave. Read off the blocks: the light a body is told of is often 0 in the open,
   *  as it was on half of a plain by a ravine (haiku-two-d, day 12, 2026-12-30). */
  under(p: Vec3): boolean { return this.depth(p, ROOF_BLOCKS) > 0; }

  /** Whether one is shut in by the ground: under it, or in a pit open to the sky, ground rising over one's head close by on
   *  every side. The mouth of a cave under a hill was one, with a lake to walk back to and no way on (haiku-4b, 2026-12-29).
   *  `rise` is how far over one's feet that ground reaches; on the way up it is 1, or one stops in a trench of one's own just
   *  under the edge. */
  private shutIn(rise = 3): boolean {
    const b = this.bot, feet = b.entity.position.offset(0, 0.2, 0).floored();
    const rises = ([x, z]: readonly [number, number]) => {
      for (let i = 1; i <= PIT_ACROSS; i++) { const at = b.blockAt(feet.offset(x * i, rise, z * i)); if (at?.boundingBox === "block") return GROUND.test(at.name) && !at.name.endsWith("_leaves"); }
      return false;
    };
    return this.depth() > 0 || SIDES.every(rises);
  }

  /** The cave it last climbed out of. */
  private escaped?: { cave: ReadonlySet<string>; until: number };
  /** Whether a walk keeps out of a cell: of a cave just climbed out of, which lay nearer to home than the way round it, and
   *  took back whoever had got out. */
  shuns(p: Vec3): boolean { return !!this.escaped && Date.now() < this.escaped.until && this.escaped.cave.has(`${p}`); }

  /**
   * After a walk underground that found no way on: cuts steps up toward the open sky for the time left, as anyone shut in a
   * cave would try. A cave is no hole one stands in (outOfHole): Pau walked about in one under the plain until starving
   * (2026-12-29). What it came to, in words; undefined where it did not apply.
   */
  async outOfCave(a: Action, r: ActionResult): Promise<ActionResult> {
    const blocked = !r.ok || r.message.includes("the way was blocked");
    if (!["go_to", "go_to_player", "explore"].includes(a.action) || !blocked) return r;
    if (!this.shutIn()) {
      const up = await this.offLedge();
      return up < 1 ? r : { ok: true, message: `${r.message}; you cut steps up through the ground, ${up} blocks${this.penned() ? "" : ", and can go on from here"}` };
    }
    const up = await this.climb(), under = this.depth();
    if (up < 1) return { ...r, message: `${r.message}; there is ground all round and above you` };
    return { ok: true, message: `${r.message}; you cut steps up through the ground, ${up} blocks${under ? `: the open sky is ${under} blocks above you` : this.shutIn(1) ? ", and are not out of the pit yet" : ", and came out under the open sky"}` };
  }

  /** Whether what one can walk over is small, and ends on every side in a wall or a drop. */
  private penned(): boolean { return this.reachable(CAVE_CELLS).length < CAVE_CELLS; }

  /** Cuts steps up out of a place too wide for a hole and too open for a pit, such as a ledge in a ravine; how far up it got. */
  private async offLedge(): Promise<number> {
    const from = this.bot.entity.position.y, tried = new Set<string>();
    while (this.left() > 5000 && this.penned()) {
      if (await this.stepUp() || await this.stepAside()) continue;
      const wall = this.reachable(CAVE_CELLS).find((p) => !tried.has(`${p}`) && (this.stepsFrom(p, 1).length || this.lowSides(p).length));
      if (!wall) break;
      tried.add(`${wall}`);
      await this.legs.walk(wall, 0, Math.min(this.left() - 1000, 10_000));
    }
    return Math.round(this.bot.entity.position.y - from);
  }

  /** On the way up out of a cave, and not out yet: the next walk goes on up first, not back down. */
  private climbing = false;
  /** After a walk that used up its time and got nowhere: shut in, the next one climbs first. Pau set out for home from one cave
   *  five times and never had the time left to climb (haiku-two-b, day 7, 2026-12-30). In words, for the walker. */
  gaveUp(risen: number): string {
    if (!this.shutIn()) return "you got no further, so the way does not lead on from here";
    this.climbing = true;
    const under = this.depth();
    if (risen >= 1) return `you cut your way ${risen} block${risen > 1 ? "s" : ""} up through the ground, and can go on up the same way${under ? `: the open sky is ${under} blocks above you` : ""}`;
    return "you got no further, for there is ground all round and above you; the way out is up";
  }

  /** Cuts steps up from the highest walls of a cave it can walk to, until the open sky or the end of its time; how far up it got. */
  private async climb(): Promise<number> {
    this.escaped = undefined;
    const from = this.bot.entity.position.y, cave = this.reachable(CAVE_CELLS), tried = new Set<string>();
    while (this.left() > 5000 && this.shutIn(this.bot.entity.position.y - from >= 1 ? 1 : 3)) {
      if (await this.stepUp()) continue;
      // In the middle of a cave there is no wall to cut, and under a pond no step: another place, the highest first.
      const wall = this.reachable(CAVE_CELLS).filter((p) => !tried.has(`${p}`) && this.stepsFrom(p, 1).length).sort((p, q) => q.y - p.y)[0];
      if (!wall) break;
      tried.add(`${wall}`);
      await this.legs.walk(wall, 0, Math.min(this.left() - 1000, 10_000));
    }
    // With no time left to climb in, the next walk climbs, and does not go back down first.
    this.climbing = this.shutIn(1) && (this.bot.entity.position.y - from >= 1 || this.left() <= 5000);
    if (!this.shutIn(1)) this.escaped = { cave: new Set(cave.filter((p) => this.depth(p)).map(String)), until: Date.now() + SHUN_MS };
    return Math.round(this.bot.entity.position.y - from);
  }

  // ---- Its own actions ----

  /** Runs one of the open world's actions; undefined for any other. */
  run(a: Action): Promise<ActionResult> | undefined {
    switch (a.action) {
      case "explore": return this.explore(a.direction, a.blocks);
      case "hunt": return this.hunt(a.animal);
      case "plant": return this.sow(a.item, a.count);
      case "build": return this.build(a.block, new Vec3(a.x, a.y, a.z));
      case "dig": return this.digAt(new Vec3(a.x, a.y, a.z));
      case "look": return this.look(new Vec3(a.x, a.y, a.z).floored());
      case "sleep": return this.sleep();
      case "breed": return this.breed(a.animal);
      case "milk": return this.milk();
      case "hit": return this.hit(a.player);
      default: return undefined;
    }
  }

  private left(): number { return this.legs.endsAt() - Date.now(); }

  /**
   * Walks toward a far spot in legs, each only asked to end nearer to it: a search for one exact spot on a hillside looks
   * through the whole hill when that spot cannot be reached, and eight bodies searching at once left none able to walk
   * (founders, 2026-12-28). Where a leg fails it goes to whatever ground it can walk to that lies nearest to the spot. Each
   * step of it ends nearer than the last, so it never goes to and fro; it ends within `near` blocks, when nothing leads on,
   * or when the action's time is up. From under the sky it goes through a cave only where nothing else leads on: Pau, out looking for Rosa, was
   * led into one and shut in there until the end of the day (haiku-two-c, day 9, 2026-12-30).
   */
  async toward(to: { x: number; z: number }, near: number): Promise<void> {
    const b = this.bot, off = (p: { x: number; z: number } = b.entity.position) => Math.hypot(to.x - p.x, to.z - p.z);
    const more = () => off() > near && this.left() > (this.shutIn() ? CLIMB_MS : 2500);
    while (more()) {
      const d = off(), gone = () => off() <= d - 4;
      for (const caves of this.under(b.entity.position.offset(0, 0.2, 0).floored()) ? [true] : [false, true]) {
        if (!more()) return;
        await this.legs.nearer(to, Math.min(HOP, d - near + 1), Math.min(this.left() - 1500, LEG_MS), caves);
        if (gone()) break;
        for (const p of this.wayRound(off, caves)) if (!more() || !(await this.legs.walk(p, 1, Math.min(this.left() - 1500, LEG_MS)))) break;
        if (gone()) break;
      }
      if (!gone()) return;
    }
  }

  /** The way on foot to the ground nearest to a spot, in stretches; none where that is no nearer than here. */
  private wayRound(off: (p?: { x: number; z: number }) => number, caves: boolean): Vec3[] {
    const from = new Map<Vec3, Vec3>(), d = off();
    let at: Vec3 | undefined = this.reachable(ROUND_CELLS, from).filter((p, i) => !i || caves || !this.under(p)).reduce((m, p) => (off(p) < off(m) ? p : m));
    if (off(at) > d - 4) return [];
    const way: Vec3[] = [];
    for (; at; at = from.get(at)) way.unshift(at);
    return way.filter((_, i) => i === way.length - 1 || (i > 0 && i % STRETCH === 0));
  }

  private async explore(direction: Parameters<typeof step>[0], blocks: number): Promise<ActionResult> {
    const b = this.bot, from = b.entity.position.clone(), way = step(direction);
    const along = () => (b.entity.position.x - from.x) * way.x + (b.entity.position.z - from.z) * way.z;
    const to = { x: from.x + way.x * blocks, z: from.z + way.z * blocks };
    await this.toward(to, 6);
    const p = b.entity.position, where = `you are at ${Math.round(p.x)} ${Math.round(p.y)} ${Math.round(p.z)}`, gone = Math.round(p.distanceTo(from));
    if (gone < 4) return { ok: false, message: `you could not get further ${direction} from here, the way is blocked: go round it or another way; ${where}` };
    return { ok: true, message: `you walked ${gone} blocks, heading ${direction}${along() < blocks - 6 ? ", until the way was blocked" : ""}; ${where}` };
  }

  private held(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const i of this.bot.inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
    return out;
  }

  /** What came into the inventory since, in words. */
  private gained(before: Record<string, number>): string {
    const now = this.held();
    return Object.keys(now).filter((i) => now[i] > (before[i] ?? 0)).map((i) => `${now[i] - (before[i] ?? 0)} ${i}`).join(" and ");
  }

  /** Steps into the gap at the foot of a trunk just cut, through the leaves of a low crown: from there one reaches its upper
   *  logs, and they fall on one's head. Paths go round leaves, so what fell inside a low crown could not be reached. */
  async standUnder(log: Vec3): Promise<void> {
    const open = (p: Vec3) => this.bot.blockAt(p)?.boundingBox === "empty", foot = log.clone();
    while (log.y - foot.y < REACH_UP && open(foot.offset(0, -1, 0))) foot.y--;
    if (!open(foot) || this.bot.entity.position.floored().equals(foot)) return;
    const from = this.bot.entity.position.floored(), steps = 2 * Math.max(Math.abs(foot.x - from.x), Math.abs(foot.z - from.z));
    if (steps > 8) return;
    for (let i = 1; i <= steps; i++) for (const up of [1, 0]) {
      const p = new Vec3(Math.round(from.x + ((foot.x - from.x) * i) / steps), foot.y + up, Math.round(from.z + ((foot.z - from.z) * i) / steps)), leaf = this.bot.blockAt(p);
      if (leaf?.name.endsWith("_leaves") && this.bot.canDigBlock(leaf)) await this.bot.dig(leaf, true);
    }
    if (open(foot.offset(0, 1, 0))) await this.legs.walk(foot, 0, 3000);
  }

  /**
   * Fells what of a tree is too high to reach from the ground, from a pile of earth or stones raised under it and taken down
   * again: three people stood half a day under oaks whose lower logs others had cut (haiku-3, day 4, 2026-12-29). How many
   * logs it broke; undefined where it holds too little to pile up.
   */
  async fellHigh(logs: readonly Vec3[], n: number): Promise<number | undefined> {
    const b = this.bot, held = () => b.inventory.items().filter((i) => PILE.test(i.name)), stock = held().reduce((s, i) => s + i.count, 0);
    const walk = new Map(this.reachable(REACH_CELLS).filter((c) => !this.deep(c)).map((c, i) => [`${c}`, i]));
    const spots = logs.flatMap((log) => {
      const foot = log.offset(0, -1, 0);
      while (log.y - foot.y <= PILE_UP + 5 && b.blockAt(foot)?.boundingBox === "empty" && b.blockAt(foot.offset(0, -1, 0))?.boundingBox === "empty") foot.y--;
      const way = walk.get(`${foot}`), pile = Math.max(0, Math.ceil(log.y + 0.5 - HEAD - ARM - foot.y));
      return way === undefined || pile > PILE_UP ? [] : [{ log, foot, way, pile }];
    }).sort((p, q) => p.pile - q.pile || p.way - q.way);
    if (!spots.length) return 0;
    const at = spots.find((s) => s.pile <= stock);
    if (!at) return undefined;
    if (!(await this.legs.walk(at.foot, 0, Math.min(this.left() - 5000, 20_000)))) return 0;
    await this.centre(at.foot);
    let got = 0, up = 0;
    const cut = async () => {
      for (let y = 1; y <= 7 && got < n && this.left() > 8000; y++) {
        const x = b.blockAt(at.foot.offset(0, up + y, 0));
        if (!x || x.boundingBox === "empty") continue;
        if (!/_(log|leaves)$/.test(x.name) || x.position.y + 0.5 - b.entity.position.y - HEAD > ARM) return;
        await this.tool(x).catch(() => undefined);
        await b.dig(x, true);
        if (x.name.endsWith("_log")) got++;
      }
    };
    await cut();
    while (got < n && up < PILE_UP && held().length && this.left() > 10_000 && logs.some((l) => l.x === at.foot.x && l.z === at.foot.z && /_log$/.test(b.blockAt(l)?.name ?? ""))) {
      if (!(await this.pileUp())) break;
      up++;
      await cut();
    }
    for (; up > 0 && this.left() > 1500; up--) { await b.dig(b.blockAt(at.foot.offset(0, up - 1, 0))!, true); await sleep(300); }
    await this.pickUp(at.foot);
    return got;
  }

  /** Stands in the middle of its cell, so that what it piles up lies under it. */
  private async centre(cell: Vec3): Promise<void> {
    const b = this.bot, to = cell.offset(0.5, 0, 0.5), off = () => Math.hypot(to.x - b.entity.position.x, to.z - b.entity.position.z);
    for (let i = 0; i < 20 && off() > 0.2; i++) {
      await b.lookAt(to.offset(0, HEAD, 0), true);
      b.setControlState("sneak", true);
      b.setControlState("forward", true);
      await sleep(50);
    }
    b.clearControlStates();
  }

  /** Puts a block under its own feet, where no side is free: in a shaft one has nowhere else for it. */
  async placeUnder(what: string): Promise<ActionResult> {
    const b = this.bot, feet = b.entity.position.offset(0, 0.2, 0).floored(), up = (n: number) => b.blockAt(feet.offset(0, n, 0));
    const over = [1, 2].map(up).find((q) => q?.boundingBox !== "empty");
    if (!PILE.test(what)) throw new Error("there is no free spot next to you to place it");
    if (over) throw new Error(`there is no free spot next to you to place it, nor under your feet: ${over.name} is over your head at ${feet.x} ${over.position.y} ${feet.z}`);
    await this.centre(feet);
    if (!(await this.pileUp(what))) throw new Error("there is no free spot next to you to place it, and you could not get it under your feet");
    return { ok: true, message: `you put ${what} under your feet, and stand one block higher, at ${feet.x} ${feet.y + 1} ${feet.z}` };
  }

  /**
   * Drops things down to somebody one cannot walk to, from a spot beside and above them with nothing between: two people stood
   * a day at the rim of a shaft with bread for whoever was in it (haiku-two-c, day 2, 2026-12-30). Undefined where there is no such spot.
   */
  async dropTo(name: string, item: number, count: number): Promise<{ ok: boolean; how: string } | undefined> {
    const b = this.bot, to = () => b.players[name]?.entity?.position, p = to();
    if (!p) return undefined;
    const across = (c: Vec3) => Math.hypot(c.x + 0.5 - p.x, c.z + 0.5 - p.z), solid = (x: number, y: number, z: number) => b.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
    const clear = (c: Vec3, q: Vec3) => solidBlocksOnLine(c.offset(0.5, HEAD, 0.5), q, solid) === 0;
    const column = p.offset(0, 0.2, 0).floored();
    // Straight to them, or over the edge of the shaft they stand in, where it is open all the way.
    const lip = (c: Vec3) => new Vec3(column.x + 0.5, c.y + 0.8, column.z + 0.5);
    const shaft = (c: Vec3) => Math.abs(c.x - column.x) + Math.abs(c.z - column.z) === 1 && clear(c, lip(c)) && Array.from({ length: c.y - column.y + 1 }, (_, i) => i).every((i) => !solid(column.x, column.y + i, column.z));
    const spots = this.reachable(NEARBY_CELLS).filter((c) => c.y > p.y && across(c) <= DROP_ACROSS).sort((m, n) => across(m) - across(n));
    const over = spots.find(shaft), from = over ?? spots.find((c) => clear(c, p.offset(0, 1, 0)));
    if (!from || !(await this.legs.walk(from, 0, Math.min(this.left() - 4000, 15_000)))) return undefined;
    const had = b.inventory.count(item, null);
    // A throw scatters: what stays on the edge is picked up and thrown again.
    for (let tries = 1; ; tries++) {
      await this.centre(from);
      await b.lookAt(over ? lip(from) : to()!.offset(0, 1, 0), true);
      await sleep(SETTLE_MS); // it flies the way the server has one looking
      const before = new Set(Object.keys(b.entities)), caught = () => Object.values(b.entities).find((e) => e.name === "item" && e.isValid && !before.has(`${e.id}`) && e.position.distanceTo(b.entity.position) < 5 && e.position.y > p.y + 2 && b.blockAt(e.position.offset(0, -0.1, 0))?.boundingBox === "block");
      await b.toss(item, null, count);
      // Where a falling thing is, is told once a second: what hangs in the air is still on its way.
      await sleep(1500);
      for (let i = 0; i < 20 && caught(); i++) await sleep(100);
      const lies = caught()?.position;
      if (!lies && b.inventory.count(item, null) <= had - count) break;
      if (lies) await this.pickUp(lies);
      if (tries < 3 && this.left() > 8000 && b.inventory.count(item, null) >= had && (await this.legs.walk(from, 0, 5000))) continue;
      const left = b.inventory.count(item, null) > had - count ? "you have it again" : `it lies at ${lies!.floored().toArray().join(" ")}`;
      return { ok: false, how: `, but it did not get down to them: ${left}` };
    }
    return { ok: true, how: ` from ${Math.round(from.y - p.y)} blocks above` };
  }

  /** One block higher, on a block of earth or stone put under its feet in a jump. */
  private async pileUp(what?: string): Promise<boolean> {
    const b = this.bot, from = b.entity.position.y, under = b.blockAt(b.entity.position.offset(0, -0.5, 0)), item = b.inventory.items().find((i) => (what ? i.name === what : PILE.test(i.name)));
    if (!under || !item || b.blockAt(b.entity.position.offset(0, 2.2, 0))?.boundingBox !== "empty") return false;
    await b.equip(item, "hand");
    await b.lookAt(under.position.offset(0.5, 1, 0.5), true);
    b.setControlState("jump", true);
    for (let i = 0; i < 20 && b.entity.position.y < from + 1.05; i++) await sleep(20);
    b.setControlState("jump", false);
    await b.placeBlock(under, new Vec3(0, 1, 0)).catch(() => undefined);
    for (let i = 0; i < 20 && !b.entity.onGround; i++) await sleep(50);
    return b.entity.position.y > from + 0.9;
  }

  /** Who stands where a block would go. */
  standing(p: Vec3): string | undefined {
    const within = (e: Entity) => Math.abs(e.position.x - p.x - 0.5) < 0.8 && Math.abs(e.position.z - p.z - 0.5) < 0.8 && e.position.y > p.y - 1.8 && e.position.y < p.y + 1;
    const e = Object.values(this.bot.entities).find((x) => x.name !== "item" && x.name !== "experience_orb" && within(x));
    return e && (e === this.bot.entity ? "you are" : `${e.username ?? `a ${e.name}`} is`);
  }

  /** Picks up what lies near a spot, a few seconds at most, where one can get to it: twice round, as what falls is told of late
   *  and rolls on. */
  async pickUp(at: Vec3): Promise<void> {
    const me = () => this.bot.entity.position;
    const lying = () => Object.values(this.bot.entities).filter((x) => x.name === "item" && x.isValid && x.position.distanceTo(at) < 5);
    // An item comes to whoever stands within a block of it, from half a block under the feet to over the head.
    const comes = (feet: Vec3, e: Entity) => Math.abs(e.position.x - feet.x) < 1.2 && Math.abs(e.position.z - feet.z) < 1.2 && e.position.y > feet.y - 0.6 && e.position.y < feet.y + 2;
    await sleep(600); // the drops land, and can be picked up half a second later
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 6 && !lying().length; i++) await sleep(100);
      if (!lying().length) return;
      const cells = this.reachable(NEARBY_CELLS).filter((c) => !this.watery(c.offset(0, 1, 0))).map((c) => c.offset(0.5, 0, 0.5));
      for (const e of lying()) {
        if (!e.isValid || this.left() < 1000 || comes(me(), e)) continue;
        const to = cells.filter((c) => comes(c, e)).sort((p, q) => p.distanceTo(e.position) - q.distanceTo(e.position))[0];
        if (to) await this.legs.walk(to.floored(), 0, 3000);
        // Into the pocket an ore left, or a gap too low to stand in: what fell there takes a little more digging.
        else if (this.hasPick() && !this.watery(e.position) && e.position.y < me().y + 1.5 && e.position.distanceTo(me()) < 5 && this.left() > 8000) await this.legs.tunnel(e.position.floored(), 0, 6000);
      }
      await sleep(400);
    }
  }

  private async hunt(kind: string): Promise<ActionResult> {
    const b = this.bot, prey = this.creatures(["Passive mobs", "Hostile mobs"], kind)[0];
    if (!prey) throw new Error(`there is no ${kind} in sight${this.animals().length ? `; you see ${[...new Set(this.animals().map((e) => e.name))].join(", ")}` : ""}`);
    const weapon = WEAPONS.map((n) => b.inventory.items().find((i) => i.name === n)).find((i) => i);
    if (weapon) await b.equip(weapon, "hand");
    const before = this.held();
    let last = prey.position.clone(), dead = false, stuck = 0;
    const died = (e: Entity) => { if (e === prey) dead = true; };
    b.on("entityDead", died);
    try {
      if (last.distanceTo(b.entity.position) > NEAR_BLOCKS) await this.toward(last, HOP);
      while (!dead && prey.isValid && this.left() > 4000) {
        if (prey.kind === "Hostile mobs" && b.health <= FAINT) return { ok: false, message: `the ${kind} hurt you badly, and you broke off the fight` };
        last = prey.position.clone();
        if (b.entity.position.distanceTo(prey.position) > 3) {
          const from = b.entity.position.clone();
          await this.legs.walk(prey.position, 2, 2000);
          await sleep(50);
          // Ines, shut in under a hill, ran at a chicken outside it for six minutes (haiku-3, day 8, 2026-12-29).
          stuck = b.entity.position.distanceTo(from) < 0.5 ? stuck + 1 : 0;
          if (stuck >= NO_WAY) return { ok: false, message: `you found no way to the ${kind} from here${this.depth() ? ": there is ground all round and above you" : ""}` };
          continue;
        }
        await b.lookAt(prey.position.offset(0, prey.height / 2, 0), true);
        b.attack(prey);
        await sleep(BLOW_MS);
      }
    } finally { b.off("entityDead", died); }
    if (!dead) return { ok: false, message: `the ${kind} got away` };
    await this.pickUp(last);
    return { ok: true, message: `you killed a ${kind} and picked up ${this.gained(before) || "nothing"}` };
  }

  private async breed(kind: string): Promise<ActionResult> {
    const b = this.bot, food = FEED[kind];
    if (!food) throw new Error(`you do not know what ${kind} eats (you can breed ${Object.keys(FEED).join(", ")})`);
    // A young one is half its parents' height: only grown animals can have young.
    const grown = this.animals(kind).filter((e) => !(e.metadata as unknown[])[16]);
    if (grown.length < 2) throw new Error(`it takes two grown ${kind} in sight, and there ${grown.length ? "is one" : "is none"}`);
    const had = b.inventory.items().filter((i) => i.name === food).reduce((n, i) => n + i.count, 0);
    if (had < 2) throw new Error(`${kind} eat ${food}, and it takes 2: you have ${had}`);
    let fed = 0;
    for (const e of grown) {
      if (fed === 2 || this.left() < 3000) break;
      if (!(await this.legs.walk(e.position, 2, 8000))) continue;
      await b.equip(this.mc.itemsByName[food].id, "hand");
      const before = this.held()[food] ?? 0;
      await b.lookAt(e.position.offset(0, e.height / 2, 0), true);
      await b.activateEntity(e);
      await sleep(400);
      if ((this.held()[food] ?? 0) < before) fed++;
    }
    return fed === 2 ? { ok: true, message: `you fed two ${kind}: they will have young` } : { ok: false, message: `you fed ${fed} ${kind}: the others would not eat now (they have young again after five minutes)` };
  }

  private async milk(): Promise<ActionResult> {
    const b = this.bot, cow = this.animals("cow").find((e) => !(e.metadata as unknown[])[16]);
    if (!cow) throw new Error("there is no grown cow in sight");
    const bucket = b.inventory.items().find((i) => i.name === "bucket");
    if (!bucket) throw new Error("you need an empty bucket to milk a cow (3 iron_ingot make one)");
    if (!(await this.legs.walk(cow.position, 2, this.left() - 3000))) return { ok: false, message: "you could not get to the cow" };
    const milk = () => this.held().milk_bucket ?? 0, before = milk();
    await b.equip(bucket, "hand");
    await b.lookAt(cow.position.offset(0, cow.height / 2, 0), true);
    await b.activateEntity(cow);
    for (let i = 0; i < 20 && milk() === before; i++) await sleep(50);
    return milk() > before ? { ok: true, message: "you milked a cow: you hold 1 milk_bucket more" } : { ok: false, message: "the cow gave no milk: each gives it once a day" };
  }

  /** One blow at a person; who feels, sees or hears it is src/world/minecraft/hits.ts's. */
  private async hit(name: string): Promise<ActionResult> {
    const b = this.bot, other = b.players[name]?.entity;
    if (!other || name === b.username) throw new Error(`${name} is not in sight`);
    if (b.entity.position.distanceTo(other.position) > 3 && !(await this.legs.walk(other.position, 2, Math.min(this.left(), 5000)))) return { ok: false, message: `${name} kept out of your reach` };
    await b.lookAt(other.position.offset(0, 1.2, 0), true);
    b.attack(other);
    await sleep(BLOW_MS);
    return { ok: true, message: `you hit ${name}` };
  }

  private clear(p: Vec3): boolean { return this.bot.blockAt(p.offset(0, 1, 0))?.name === "air"; }

  /** Plants as many as asked, held and there is time for; says where, and why no more. */
  private async sow(what: string, count: number): Promise<ActionResult> {
    const at: string[] = [];
    let why = "";
    while (at.length < count && (!at.length || this.left() > 8000)) {
      try { at.push(await this.plant(what)); } catch (e) {
        if (!at.length) throw e;
        why = `; then ${(e as Error).message}`;
        break;
      }
    }
    return { ok: true, message: `you planted ${at.length > 1 ? `${at.length} ` : ""}${what} at ${at.join(", ")}${CROPS[what] ? "; it takes time to ripen, longer away from water" : ""}${why}` };
  }

  /** Plants one, and says where it stands. */
  private async plant(what: string): Promise<string> {
    const b = this.bot, seed = this.mc.itemsByName[what], crop = CROPS[what];
    if (!seed || (!crop && !what.endsWith("_sapling"))) throw new Error(`${what} cannot be planted (you can plant ${Object.keys(CROPS).join(", ")} and saplings)`);
    if (!b.inventory.items().some((i) => i.name === what)) throw new Error(`you have no ${what}`);
    const soil = (n: string) => n === "grass_block" || n === "dirt";
    let bed = crop ? this.legs.scan((n) => n === "farmland", 12, 3).find((p) => this.clear(p)) : this.legs.scan(soil, 6, 2).find((p) => this.clear(p) && p.distanceTo(b.entity.position) > 2);
    if (!bed && crop) {
      const hoe = b.inventory.items().find((i) => i.name.endsWith("_hoe"));
      if (!hoe) throw new Error("there is no tilled soil here, and you need a hoe to till some");
      const water = this.legs.scan((n) => n === "water", 12, 2);
      const spots = this.legs.scan(soil, 12, 2).filter((p) => this.clear(p));
      // Soil stays wet within four blocks of water at its height.
      const wet = spots.find((p) => water.some((w) => w.y === p.y && Math.abs(w.x - p.x) <= 4 && Math.abs(w.z - p.z) <= 4));
      const at = wet ?? spots[0];
      if (!at) throw new Error("there is no soil to till near you");
      if (!(await this.legs.walk(at.offset(0, 1, 0), 2, this.left()))) throw new Error("you could not get to the soil");
      await b.equip(hoe, "hand");
      await b.activateBlock(b.blockAt(at)!);
      for (let i = 0; i < 20 && b.blockAt(at)?.name !== "farmland"; i++) await sleep(100);
      if (b.blockAt(at)?.name !== "farmland") throw new Error("the soil would not till");
      bed = at;
    }
    if (!bed) throw new Error("there is no soil for it near you");
    if (!(await this.legs.walk(bed.offset(0, 1, 0), 2, this.left()))) throw new Error("you could not get to the soil");
    await b.equip(seed.id, "hand");
    await b.placeBlock(b.blockAt(bed)!, new Vec3(0, 1, 0));
    await sleep(SETTLE_MS);
    return `${bed.x} ${bed.y + 1} ${bed.z}`;
  }

  private async reach(p: Vec3): Promise<void> {
    if (this.bot.entity.position.offset(0, 1.6, 0).distanceTo(p.offset(0.5, 0.5, 0.5)) <= 4) return;
    if (!(await this.legs.walk(p, 3, Math.min(this.left(), 20_000))) && !(await this.cutTo(p, 3))) throw new Error(`you could not get within reach of ${p.x} ${p.y} ${p.z}`);
  }

  /** A bed lies two blocks long, away from whoever puts it down: a side with both free, and nobody standing there. */
  async placeBed(what: string): Promise<ActionResult> {
    const b = this.bot, feet = b.entity.position.offset(0, 0.2, 0).floored();
    const people = Object.values(b.players).flatMap((p) => (p.entity ? [p.entity.position.offset(0, 0.2, 0).floored()] : []));
    const free = (q: Vec3) => ["air", "cave_air", "short_grass"].includes(b.blockAt(q)?.name ?? "") && b.blockAt(q.offset(0, -1, 0))?.boundingBox === "block" && !people.some((p) => p.equals(q));
    for (const [x, z] of SIDES) {
      const foot = feet.offset(x, 0, z), head = feet.offset(2 * x, 0, 2 * z);
      if (!free(foot) || !free(head)) continue;
      await b.equip(this.mc.itemsByName[what].id, "hand");
      try { await b.placeBlock(b.blockAt(foot.offset(0, -1, 0))!, new Vec3(0, 1, 0)); } catch { continue; }
      await sleep(SETTLE_MS);
      return { ok: true, message: `you placed ${what} at ${foot.x} ${foot.y} ${foot.z}` };
    }
    throw new Error("a bed needs two free blocks in a line next to you: there is no room for it here");
  }

  private groundWords(p: Vec3): string {
    try { return `the ground there ends at y ${groundY(this.bot, p.x, p.z)}, so a first block goes at y ${groundY(this.bot, p.x, p.z) + 1}`; } catch { return "build from the ground or from a block already there"; }
  }

  private async build(what: string, p: Vec3): Promise<ActionResult> {
    const b = this.bot, item = b.inventory.items().find((i) => i.name === what);
    if (!item || !this.mc.blocksByName[what]) throw new Error(`you have no ${what}${item ? " that can be placed" : ""}`);
    await this.reach(p);
    const there = b.blockAt(p);
    if (!there) throw new Error(`${p.x} ${p.y} ${p.z} is out of sight`);
    if (there.name === what) return { ok: false, message: `there is already ${what} at ${p.x} ${p.y} ${p.z}` };
    if (there.boundingBox === "block") throw new Error(`${there.name} is in the way at ${p.x} ${p.y} ${p.z}: dig it out first`);
    if (there.name.endsWith("grass") || there.name.endsWith("fern")) await b.dig(there, true);
    const side = AROUND.map(([x, y, z]) => new Vec3(x, y, z)).find((d) => b.blockAt(p.plus(d))?.boundingBox === "block");
    if (!side) throw new Error(`there is nothing to put it against at ${p.x} ${p.y} ${p.z}: ${this.groundWords(p)}`);
    // A body cannot be where the block goes.
    const me = b.entity.position.floored();
    if (me.x === p.x && me.z === p.z && (me.y === p.y || me.y + 1 === p.y)) {
      const aside = AROUND.filter(([, y]) => y === 0).map(([x, , z]) => me.offset(x, 0, z))
        .find((q) => b.blockAt(q)?.boundingBox === "empty" && b.blockAt(q.offset(0, 1, 0))?.boundingBox === "empty" && b.blockAt(q.offset(0, -1, 0))?.boundingBox === "block");
      if (!aside || !(await this.legs.walk(aside, 0, 3000))) throw new Error("you are standing where the block would go");
    }
    await b.equip(item, "hand");
    const who = this.standing(p);
    if (who) throw new Error(`${who} standing where the block would go`);
    await b.placeBlock(b.blockAt(p.plus(side))!, side.scaled(-1));
    await sleep(SETTLE_MS);
    return { ok: true, message: `you put ${what} at ${p.x} ${p.y} ${p.z}` };
  }

  private async digAt(p: Vec3): Promise<ActionResult> {
    const b = this.bot, before = this.held();
    await this.reach(p);
    const block = b.blockAt(p);
    if (!block || block.boundingBox === "empty" && !block.diggable || block.name === "air") throw new Error(`there is nothing to dig at ${p.x} ${p.y} ${p.z}`);
    if (!b.canDigBlock(block)) throw new Error(`you cannot dig ${block.name} from here`);
    // Digging without the right tool is allowed, only it gives nothing: it is how one gets out of a hole.
    await this.tool(block).catch(() => undefined);
    await b.dig(block, true);
    await this.pickUp(p);
    return { ok: true, message: `you dug out ${block.name} at ${p.x} ${p.y} ${p.z} and got ${this.gained(before) || "nothing"}` };
  }

  /** What stands at a position, for one who can see it; in the air, also what lies below. */
  private async look(p: Vec3): Promise<ActionResult> {
    const b = this.bot, at = (q: Vec3) => `${q.x} ${q.y} ${q.z}`, far = Math.round(p.distanceTo(b.entity.position));
    if (far > LOOK_BLOCKS) throw new Error(`${at(p)} is ${far} blocks away, too far to make out: go closer`);
    const sees = (q: Vec3) => seesCell(b.entity.position, q, (x, y, z) => b.blockAt(new Vec3(x, y, z))?.boundingBox === "block");
    const block = b.blockAt(p);
    if (!block || !sees(p)) throw new Error(`you cannot see ${at(p)} from here: something stands in the way`);
    await b.lookAt(p.offset(0.5, 0.5, 0.5), true);
    if (!/(^|_)air$/.test(block.name)) return { ok: true, message: `at ${at(p)} there is ${block.name}` };
    const under = p.clone();
    while (/(^|_)air$/.test(b.blockAt(under)?.name ?? "") && p.y - under.y < LOOK_BLOCKS) under.y--;
    const ground = b.blockAt(under);
    return { ok: true, message: `at ${at(p)} there is nothing but air${ground && sees(under) ? `; below it, at ${at(under)}, there is ${ground.name}` : ""}` };
  }

  /** Sleeps until morning; Minecraft skips the night once everyone sleeps. */
  private async sleep(): Promise<ActionResult> {
    const b = this.bot, beds = () => this.legs.scan((n) => n.endsWith("_bed"), 24, 6);
    if (!beds().length) throw new Error(`there is no bed within 24 blocks${this.home && this.home.at.distanceTo(b.entity.position) > HOME_FAR ? `; ${this.wayHome()}` : ""} (a bed is crafted from 3 wool and 3 planks)`);
    const night = () => b.time.timeOfDay >= NIGHT || b.isRaining && b.time.timeOfDay >= NIGHT_IN_RAIN;
    if (b.time.timeOfDay < DUSK) throw new Error("it is not night: nobody can sleep now");
    while (!night() && this.left() > 5000) await sleep(250); // at dusk one goes to bed and lies awake a while
    // A bed is two blocks, and the client hears of its head a moment after its foot: just placed, it is half a bed.
    for (let i = 0; i < 10 && !beds().some((p) => bedHead(b.blockAt(p)!)); i++) await sleep(100);
    // The nearest nobody lies in; two may set out for the same one, so the next is tried when it turns out taken.
    const free = beds().filter((p) => bedHead(b.blockAt(p)!) === "free");
    let why = "every bed near you is taken";
    for (const at of free.slice(0, 4)) {
      if (this.left() < 5000 || b.isSleeping) break;
      if (!(await this.legs.walk(at, 2, Math.min(this.left(), 20_000)))) { why = "you could not get to the bed"; continue; }
      try { await b.sleep(b.blockAt(at)!); break; } catch (e) { why = (e as Error).message; }
    }
    if (!b.isSleeping) throw new Error(why);
    while (b.isSleeping && this.left() > 1000) await sleep(250);
    if (b.isSleeping) { await b.wake(); return { ok: false, message: "you lay in bed, but the night did not end" }; }
    const morning = () => b.time.timeOfDay < 12000 || b.time.timeOfDay >= 23_450; // the sun wakes sleepers a little before the day turns
    for (let i = 0; i < 15 && !morning(); i++) await sleep(200); // the hour is told once a second
    if (!morning()) return { ok: false, message: `${b.food ? "something" : "hunger"} woke you before morning` };
    return { ok: true, message: "you slept until morning" };
  }
}

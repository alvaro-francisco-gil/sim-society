import mineflayer, { Bot } from "mineflayer";
import pathfinderPkg from "mineflayer-pathfinder";
import minecraftData from "minecraft-data";
import { Vec3 } from "vec3";
import { Action } from "../../agent/actions.js";
import { ChatLine, Observation } from "../../agent/observation.js";
import { addressee } from "../../analysis/look.js";
import { solidBlocksOnLine } from "../beacons.js";
import { type Hearing, heardMessage } from "../hearing.js";
import { type HitNoticed, SEE_BLOCKS } from "../hits.js";
import { slotAlreadyHolds } from "../pad-rules.js";
import { FUEL, RECIPES, SMELT_SECONDS } from "../recipes.js";
import { blocksFor, dropOf, nothingNear } from "../grounds.js";
import type { ActionResult } from "../../sim/run.js";
import { groundY } from "./grove.js";
import { Pad } from "./pad.js";
import type { Routes } from "./routes.js";
import { LUCKY_DROPS, SIGHT_BLOCKS, directionTo } from "../wild.js";
import { GROUND, LANDMARK_BLOCKS, ROCK, type Rest, WATER, Wild, bedHead } from "./wild.js";

const { pathfinder, Movements, goals } = pathfinderPkg;
type CraftRecipe = ReturnType<Bot["recipesFor"]>[number];
// eslint-disable-next-line @typescript-eslint/no-explicit-any

/** How long a crafting window must stay quiet before a craft takes its contents as the server's, ms (two ticks). */
const QUIET_MS = 100;

/** How far a craft looks for a crafting table to walk to. */
export const TABLE_BLOCKS = 8;
const NOTABLE = /(_log|_ore|crafting_table|chest|furnace|water|lava|wheat|carrots|potatoes|_bed|sugar_cane|pumpkin|melon)$/;

/** A packet Mineflayer could read only in part: harmless here. */
export function isPartialRead(err: unknown): boolean {
  const e = err as { partialReadError?: boolean; name?: string; message?: string } | undefined;
  return !!e && (e.partialReadError === true || e.name === "PartialReadError" || /PartialReadError/.test(String(e.message)));
}

/** The protocol client's two calls a window's state id passes through. */
interface PacketClient {
  on(event: string, listener: (packet: { windowId: number; stateId: number }) => void): unknown;
  write(name: string, params: Record<string, unknown>): void;
}

/**
 * Every window click carries the state id of the window it clicks. Mineflayer keeps one state id for all windows,
 * taken from the last slot packet of any of them; Paper follows each click in a crafting table with a slot packet for
 * the player's own inventory, and a give with one for no window at all, so the next click carried another window's
 * id, the server took it as stale and sent the whole window back, over what the click had just changed. With this
 * and craftAt's awaited clicks a craft goes through; without either it did not (probed live, 2026-12-21).
 */
export function stateIdPerWindow(client: PacketClient): void {
  const ids = new Map<number, number>();
  const keep = (p: { windowId: number; stateId: number }) => { ids.set(p.windowId, p.stateId); };
  client.on("window_items", keep);
  client.on("set_slot", keep);
  const write = client.write.bind(client);
  client.write = (name, params) => {
    const id = ids.get(params.windowId as number);
    // A state id of -1 is Mineflayer asking on purpose for the whole window (its syncWindow).
    write(name, name === "window_click" && params.stateId !== -1 && id !== undefined ? { ...params, stateId: id } : params);
  };
}

export interface ConnectOptions {
  username: string; host: string; port: number; version: string;
  /** Run start, so every timestamp is relative to it. */
  t0: number;
  /** In the open world (docs/wild.md): the body can do what living there takes, and a death is final. */
  wild?: boolean;
}

/** One agent's body in the Minecraft world: it perceives and acts, and knows nothing of minds. */
/** Minecraft's game mode number for spectators: a person watching a run, invisible to agents. */
const SPECTATOR = 3;
/** Eye height above the feet, blocks. */
export const EYE = 1.62;

/** Path search per body per physics tick (50 ms), in ms. */
export const PATH_MS_PER_TICK = 4;

/** How far apart bodies stop, in blocks. */
const PACE = 1.1;

type Moves = InstanceType<typeof Movements>;
/**
 * A walk changes nothing in the world: it neither digs (walks dug through a campus's walls and doors,
 * 2026-12-19) nor builds up or across with what the body carries. Glass panes and bars are walls, never a
 * floor: the pathfinder planned walks along the top of a gallery's pane railing, where a body cannot stand.
 * Doors, open or closed, are walls too (schematic buildings are placed without them, src/world/schematic.ts).
 * No parkour: fewer falls, more predictable paths. No cutting a corner: a diagonal step needs both cells beside
 * it clear, as the pathfinder asks only one; a body steering past a doorway's pillar catches on it, and Hugo
 * stood a whole day in dorm 4's doorway trying the same step (2026-12-20).
 */
export function walkingOnly(moves: Moves): Moves {
  moves.canDig = false;
  moves.allow1by1towers = false;
  moves.scafoldingBlocks = [];
  moves.allowParkour = false;
  for (const b of moves.bot.registry.blocksArray) if (b.name.endsWith("glass_pane") || b.name === "iron_bars") moves.fences.add(b.id);
  const m = moves as unknown as Diagonal;
  const diagonal = m.getMoveDiagonal.bind(m);
  m.getMoveDiagonal = (node, dir, neighbors) => {
    const up = m.getBlock(node, dir.x, 0, dir.z).physical ? 1 : 0;
    const clear = (dx: number, dz: number) => m.getBlock(node, dx, up, dz).safe && m.getBlock(node, dx, up + 1, dz).safe;
    if (clear(dir.x, 0) && clear(0, dir.z)) diagonal(node, dir, neighbors);
  };
  return moves;
}

/** Walking in the open world. */
function wildMoves(bot: Bot): Moves {
  const moves = walkingOnly(new Movements(bot));
  // Magma burns whoever stands on it, and drags swimmers down onto it: one of eight founders died so (2026-12-29).
  moves.fences.add(bot.registry.blocksByName.magma_block.id); // a block, and no floor
  moves.blocksToAvoid.add(bot.registry.blocksByName.bubble_column.id);
  // Nobody walks home under water: the shortest way led out of a well into a drowned cave, and Nuria took it (2026-12-29).
  const watery = (b: { name?: string } | null) => WATER.test(b?.name ?? "");
  moves.exclusionAreasStep.push((b) => (watery(b) && b.position && watery(bot.blockAt(b.position.offset(0, 1, 0))) ? 100 : 0));
  // Whoever swims at the top of deep water climbs out onto a bank one block up. The pathfinder measures the step from the
  // bottom of the water and holds it to be too high: Ines sat a day and a night in a pool under the village (2026-12-29).
  const m = moves as unknown as Climb, jumpUp = m.getMoveJumpUp.bind(m), look = m.getBlock.bind(m);
  m.getMoveJumpUp = (node, dir, neighbors) => {
    if (!look(node, 0, 0, 0).liquid || look(node, 0, 1, 0).liquid) return jumpUp(node, dir, neighbors);
    m.getBlock = (n, dx, dy, dz) => { const b = look(n, dx, dy, dz); return dx === 0 && dy === -1 && dz === 0 ? { ...b, height: node.y } : b; };
    try { jumpUp(node, dir, neighbors); } finally { m.getBlock = look; }
  };
  return moves;
}

/** The parts of mineflayer-pathfinder's Movements a diagonal step is made of (lib/movements.js). */
interface Diagonal {
  getBlock(node: unknown, dx: number, dy: number, dz: number): { physical: boolean; safe: boolean };
  getMoveDiagonal(node: unknown, dir: { x: number; z: number }, neighbors: unknown[]): void;
}

/** And those a step up is made of. */
interface Climb {
  getBlock(node: { y: number }, dx: number, dy: number, dz: number): { liquid: boolean; height: number };
  getMoveJumpUp(node: { y: number }, dir: { x: number; z: number }, neighbors: unknown[]): void;
}

/** Anywhere a body can stand that is within so many blocks of a spot on the map, whatever its height. */
class Nearer extends goals.Goal {
  constructor(private x: number, private z: number, private within: number) { super(); }
  private off(n: { x: number; z: number }): number { return Math.hypot(n.x + 0.5 - this.x, n.z + 0.5 - this.z); }
  override heuristic(n: { x: number; z: number }): number { return Math.max(0, this.off(n) - this.within); }
  override isEnd(n: { x: number; z: number }): boolean { return this.off(n) <= this.within; }
}
/** In the open world a walk's last stretch, planned to the exact spot; what is longer goes in legs first. */
const LEG_BLOCKS = 20;
/** What is gathered from nearer than this is chosen by the walk to it. */
const NEAR_BLOCKS = 24;

/** Less light of the sky than this, of 15 and one less with each block from the open, is well inside a cave, by night as by day. */
const CAVE_LIGHT = 4;
const isDark = (b: { boundingBox: string; skyLight?: number }) => b.boundingBox === "empty" && (b.skyLight ?? 15) < CAVE_LIGHT;

/** Block columns (x,z) an agent is felling right now, by its name. */
const claims = new Map<string, string>();

/** How long a body and the server wait for a word from each other: as long as infra/minecraft/compose.yml says. This PC short of
 *  memory for 30 s, the usual wait, ended a run people could still have been in (2026-12-29). */
const PATIENCE_MS = 120_000;

/** No further than this, one is told of the ground or wall between oneself and somebody. */
const CLOSE_BLOCKS = 12;

/** In the open world the last stretch up to somebody is given this long, and what is left goes to digging a way (Wild.cutTo). */
const NEAR_WALK_MS = 25_000;

/** A walk that ran out of time no further than this from where it began got nowhere. */
const STUCK_BLOCKS = 6;

export class MinecraftBody {
  private inbox: ChatLine[] = [];
  private seen: string[] = [];
  /** How it walks. */
  private moves?: Moves;
  private hits: HitNoticed[] = [];
  private walkMs = 20_000;
  /** When the action now running must have answered by (ms since the epoch). */
  private endsAt = 0;
  /** Whether an action other than waiting is under way. */
  private acting = false;
  /** Why the last walk ended short of its goal, in the words an agent is told. */
  private walkEnd = "stopped";
  /** A walk out of time goes on (toward the next period's room once the bell rang): it reports, and the body keeps walking. */
  private keepWalking = false;
  /** What the world states about itself at every step (the state of a commons), when it has one. */
  worldStatus?: () => string[];
  /** Hearing by distance (the scenario's `hearing`); absent, public chat is heard server-wide. */
  hearing?: Hearing;
  /** Whether a line reaches this body at all (people's commands and refused speech do not; src/sim/people.ts). */
  hears?: (from: string, text: string, to?: string) => boolean;
  /** Hands items over at once (the server's clear and give) instead of tossing them: in a team room a toss was picked
   *  up by whoever stood nearest, the giver too, and a maker waited for pieces that never came (2026-12-20). */
  handOver?: (to: string, item: string, n: number) => void;
  /** Whether a block stands on a building's footprint, where nothing is broken (src/world/grounds.ts); absent, nowhere. */
  inBuilding?: (p: { x: number; z: number }) => boolean;
  /** Whether two spots are in one room of a building; absent, everywhere is. */
  sameRoom?: (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => boolean;
  /** Pads this body can lay blocks on with place_at; the nearest within reach is used. */
  pads: Pad[] = [];
  /** The building's walking routes (src/world/minecraft/routes.ts): a walk to a room's entry follows them. */
  routes?: Routes;
  /** What a body in the open world can do, sees and feels besides (src/world/minecraft/wild.ts). */
  private wild?: Wild;
  private mc: ReturnType<typeof minecraftData>;
  private constructor(readonly bot: Bot, private t0: number, wild = false) {
    this.mc = minecraftData(bot.version);
    if (wild) this.wild = new Wild(bot, {
      walk: (p, range, ms) => this.walk(new goals.GoalNear(p.x, p.y, p.z, range), Math.max(500, ms)),
      nearer: async (p, by, ms) => {
        this.underSky = !this.dark(bot.entity.position);
        try { return await this.walk(new Nearer(p.x, p.z, Math.hypot(p.x - bot.entity.position.x, p.z - bot.entity.position.z) - by), Math.max(500, ms)); } finally { this.underSky = false; }
      },
      dark: (p) => this.dark(p),
      sees: (p) => this.hasInSight(p), busy: () => this.acting,
      scan: (match, radius, dy) => this.scan(match, radius, dy), standable: (p) => this.standable(p.x, p.y, p.z), tunnel: (p, range, ms) => this.tunnel(new goals.GoalNear(p.x, p.y, p.z, range), ms), endsAt: () => this.endsAt,
    });
    const now = () => Date.now() - t0;
    bot.on("chat", (from, text) => {
      if (from !== bot.username && this.canHear(from) && (this.hears?.(from, text) ?? true)) { this.inbox.push({ from, text, t: now() }); this.wild?.talked(); }
    });
    // Announcements from the world itself (seasons, the state of a commons).
    // Mineflayer reports one tellraw twice, so a line just heard is not heard again.
    bot.on("messagestr", (text) => {
      if (!text.startsWith("[World] ")) return;
      const line = { from: "World", text: text.slice(8), t: now() }, last = this.inbox.at(-1);
      if (last?.from === "World" && last.text === line.text && line.t - last.t < 1000) return;
      this.inbox.push(line);
    });
    bot.on("whisper", (from, text) => {
      if (from !== bot.username && (this.hears?.(from, text, bot.username) ?? true)) { this.inbox.push({ from, text, t: now(), private: true }); this.wild?.talked(); }
    });
    // What others do within sight: who picked up what, and notable blocks broken or placed.
    bot.on("playerCollect", (collector, collected) => {
      const who = collector.username;
      if (!who || who === bot.username || collector.position.distanceTo(bot.entity.position) > 16) return;
      const item = (collected as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
      if (item) this.note(`${who} picked up ${item.count} ${item.name}`);
    });
    bot.on("blockUpdate", (oldBlock, newBlock) => {
      if (!oldBlock || !newBlock || oldBlock.name === newBlock.name) return;
      const pos = newBlock.position;
      if (pos.distanceTo(bot.entity.position) > 16) return;
      const near = Object.values(bot.players)
        .filter((p) => p.entity && p.gamemode !== SPECTATOR && p.username !== bot.username && p.entity.position.distanceTo(pos) < 6)
        .sort((a, c) => a.entity!.position.distanceTo(pos) - c.entity!.position.distanceTo(pos))[0]?.username;
      const by = near ? ` near ${near}` : "";
      if (NOTABLE.test(oldBlock.name) && newBlock.name === "air") this.note(`a ${oldBlock.name} was broken${by}`);
      else if (oldBlock.name === "air" && newBlock.name !== "air" && newBlock.name !== "fire") this.note(`a ${newBlock.name} was placed${by}`);
    });
  }

  /** Drops what was heard and seen but not yet observed: a new phase starts with a clean slate. */
  forget(): void { this.inbox = []; this.seen = []; this.hits = []; }
  where(): { x: number; y: number; z: number } { const p = this.bot.entity.position; return { x: p.x, y: p.y, z: p.z }; }
  ground(): string { return this.bot.blockAt(this.bot.entity.position.offset(0, -0.5, 0))?.name ?? "unknown"; }
  food(): number { return this.bot.food; }
  /** What it keeps between runs of a village's life (Wild.keeps). */
  rest(): Rest | undefined { return this.wild?.keeps(); }
  recall(r: Rest): void { this.wild?.recall(r); }
  /** What it holds, by item. */
  held(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const it of this.bot.inventory.items()) out[it.name] = (out[it.name] ?? 0) + it.count;
    return out;
  }
  /** Beds within a distance, each counted once. */
  bedsNear(blocks: number): number {
    return this.scan((n) => n.endsWith("_bed"), blocks, 8).filter((p) => bedHead(this.bot.blockAt(p)!)).length;
  }
  health(): number { return this.bot.health; }
  /** Calls f once if the body dies, with the cause in the server's words ("Eva starved to death"). */
  onDeath(f: (cause: string) => void): void {
    let said = "";
    this.bot.on("messagestr", (text) => { if (text.startsWith(`${this.name} `)) said = text; });
    this.bot.once("death", () => { this.halt(); setTimeout(() => f(said || `${this.name} died`), 300); }); // the words come just after
  }
  walkingTo(): { x: number; y: number; z: number } | undefined {
    const g = this.bot.pathfinder.goal as { x?: number; y?: number; z?: number } | null;
    return g && g.x !== undefined && g.y !== undefined && g.z !== undefined ? { x: g.x, y: g.y, z: g.z } : undefined;
  }
  /** A hit this body felt, saw or heard (src/world/hits.ts), in its next observation. */
  feel(h: HitNoticed): void { this.hits.push(h); }

  /** Something another did in its sight, in its next observation. */
  sees(what: string): void { this.note(what); }
  /** Whether it can see what someone standing there does with their hands, whichever way it faces: people look round. */
  hasInSight(at: { x: number; y: number; z: number }): boolean {
    const there = new Vec3(at.x, at.y, at.z), me = this.bot.entity.position;
    return me.distanceTo(there) <= SEE_BLOCKS && this.clear(me, there);
  }

  /** Whether a public message from this player reaches this body: within the radius and, with
   *  wallsBlock, nothing solid on the line between their eyes. A speaker out of sight is not heard. */
  private canHear(from: string): boolean {
    if (!this.hearing) return true;
    const other = this.bot.players[from]?.entity;
    return !!other && this.reaches(other.position, this.bot.entity.position, this.hearing.sayRadius);
  }

  private reaches(a: Vec3, b: Vec3, radius: number): boolean {
    return a.distanceTo(b) <= radius && (!this.hearing?.wallsBlock || this.clear(a, b));
  }

  /** Nothing solid between the eyes of two who stand there. */
  private clear(a: Vec3, b: Vec3): boolean {
    const eye = (p: Vec3) => ({ x: p.x, y: p.y + EYE, z: p.z });
    return solidBlocksOnLine(eye(a), eye(b), (x, y, z) => this.bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block") === 0;
  }

  /** Who a public message from this body reaches, by the same rule each listener applies. */
  private hearers(): string[] {
    const me = this.bot.entity.position;
    return Object.values(this.bot.players)
      .filter((p) => p.username !== this.bot.username && p.entity && p.gamemode !== SPECTATOR && this.reaches(me, p.entity.position, this.hearing!.sayRadius))
      .map((p) => p.username).sort();
  }

  private note(what: string): void {
    this.seen.push(what);
  }

  static connect(o: ConnectOptions): Promise<MinecraftBody> {
    return new Promise((resolve, reject) => {
      // Mineflayer prints every protocol error by default. Some 1.21.1 packets fail to parse in
      // part (PartialReadError) and are harmless, so those are dropped; every other error is printed.
      const bot = mineflayer.createBot({ host: o.host, port: o.port, username: o.username, version: o.version, auth: "offline", logErrors: false, respawn: !o.wild, checkTimeoutInterval: PATIENCE_MS });
      bot.on("error", (err) => { if (!isPartialRead(err)) console.error(err); });
      stateIdPerWindow(bot._client as unknown as PacketClient);
      // The packet parser prints partial reads itself, outside any event; its parser is rebuilt
      // at every protocol state change, so it is quietened after each one.
      const quiet = () => {
        const parser = (bot._client as unknown as { deserializer?: { noErrorLogging: boolean } }).deserializer;
        if (parser) parser.noErrorLogging = true;
      };
      quiet();
      bot._client.on("state", quiet);
      const fail = (why: unknown) => reject(new Error(`${o.username} could not join: ${String(why)}`));
      const timer = setTimeout(() => fail("timeout after 60 s"), 60_000);
      bot.once("kicked", fail);
      const joinError = (err: unknown) => { if (!isPartialRead(err)) fail(err); };
      bot.on("error", joinError);
      bot.once("spawn", () => {
        clearTimeout(timer);
        bot.off("error", joinError);
        bot.loadPlugin(pathfinder);
        const moves = o.wild ? wildMoves(bot) : walkingOnly(new Movements(bot));
        // Wall-clock time, so the short tickTimeout below leaves a search far less computing in it: at 15 s,
        // Qwen's walks across the campus's floors stopped short (2026-12-19).
        // In the open world long walks go in legs (Wild.toward), and a leg that leads nowhere is given up soon.
        bot.pathfinder.thinkTimeout = o.wild ? 8000 : 60_000;
        // Every body of a run shares one event loop: at the default 40 ms of path search per 50 ms tick, nine
        // walking at once starved one another's movement (a 28 s walk across the campus took over 60 s, 2026-12-19).
        bot.pathfinder.tickTimeout = PATH_MS_PER_TICK;
        const body = new MinecraftBody(bot, o.t0, o.wild);
        if (o.wild) moves.exclusionAreasStep.push((b) => (body.wild!.shuns(b.position) || (body.underSky && isDark(b)) ? 200 : 0));
        body.moves = moves;
        bot.pathfinder.setMovements(moves);
        resolve(body);
      });
    });
  }

  get name(): string { return this.bot.username; }

  observe(lastResult?: ActionResult): Observation {
    const b = this.bot;
    const inventory: Record<string, number> = {};
    for (const it of b.inventory.items()) inventory[it.name] = (inventory[it.name] ?? 0) + it.count;
    const nearbyBlocks: Record<string, number> = {};
    for (const p of this.scan((n) => NOTABLE.test(n) || (!!this.wild && ROCK.test(n)), 16, 8)) {
      if (this.wild && !this.wild.shows(p)) continue;
      const block = b.blockAt(p)!, n = block.name;
      if (this.wild && n.endsWith("_bed") && block.getProperties().part === "foot") continue; // a bed is two blocks and one bed
      nearbyBlocks[n] = (nearbyBlocks[n] ?? 0) + 1;
    }
    const nearbyPlayers = Object.values(b.players)
      .filter((p) => p.username !== b.username && p.entity && p.gamemode !== SPECTATOR) // a person watching is not there
      .map((p) => {
        const at = p.entity!.position, distance = at.distanceTo(b.entity.position);
        return { name: p.username, distance, ...(this.wild && distance <= CLOSE_BLOCKS && !this.wild.facing(at) ? { walled: true as const } : {}) };
      })
      .filter((p) => !this.wild || p.distance <= SIGHT_BLOCKS)
      .sort((a, c) => a.distance - c.distance);
    const chat = this.inbox.splice(0);
    const seen = this.seen.splice(0), hits = this.hits.splice(0);
    const pos = b.entity.position;
    return {
      t: Date.now() - this.t0,
      position: { x: pos.x, y: pos.y, z: pos.z },
      health: b.health, food: b.food, timeOfDay: b.time.timeOfDay,
      inventory, nearbyBlocks, nearbyPlayers, chat, seen, lastResult,
      ...(hits.length ? { hits } : {}),
      ...(this.worldStatus ? { world: this.worldStatus() } : {}),
      ...(this.wild ? { feel: this.wild.feel(), world: this.wild.around(Object.keys(nearbyBlocks)) } : {}),
      look: { yaw: b.entity.yaw, pitch: b.entity.pitch },
    };
  }

  /** Turns to face a player in sight, as a person turns to whom they speak to. Never throws. */
  private async face(name: string | undefined): Promise<void> {
    const p = name ? this.bot.players[name]?.entity : undefined;
    if (p) await this.bot.lookAt(p.position.offset(0, 1.6, 0)).catch(() => undefined);
  }

  /** Walks within reach of a player; in the open world with nothing solid between, digging through where no walk leads. */
  private async walkUpTo(name: string): Promise<boolean> {
    const p = this.player(name).position, near = new goals.GoalNear(p.x, p.y, p.z, 2);
    if (!this.wild) return this.walk(near, this.walkMs);
    if ((await this.walk(near, Math.min(this.walkMs, NEAR_WALK_MS))) && this.wild.facing(this.player(name).position)) return true;
    return (await this.wild.cutTo(this.player(name).position, 1)) && this.wild.facing(this.player(name).position);
  }

  /** The other agents in sight, as addressee() reads them. */
  private others(): { name: string; distance: number }[] {
    const b = this.bot;
    return Object.values(b.players)
      .filter((p) => p.username !== b.username && p.entity && p.gamemode !== SPECTATOR)
      .map((p) => ({ name: p.username, distance: p.entity!.position.distanceTo(b.entity.position) }));
  }

  /** Runs one action. On timeout the action is cancelled and allowed to settle, so it never
   *  keeps moving the body while the next action runs. */
  async execute(a: Action, timeoutMs = 60_000, o: { keepWalking?: boolean } = {}): Promise<ActionResult> {
    this.walkMs = Math.max(1000, timeoutMs - 3000); // a bounded walk ends, and reports, before the action times out
    this.endsAt = Date.now() + this.walkMs;
    this.keepWalking = !!o.keepWalking;
    this.acting = a.action !== "wait";
    const from = this.bot.entity.position.clone();
    const cramped = this.wild && a.action === "go_to" ? this.noRoom(a) : undefined;
    if (cramped) { this.acting = false; return { ok: false, message: cramped }; }
    const running = (this.wild ? this.runWild(this.wild, a) : this.run(a)).catch((e: Error): ActionResult => ({ ok: false, message: e.message }));
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), timeoutMs); });
    const first = await Promise.race([running, timedOut]);
    clearTimeout(timer);
    if (first === "timeout") {
      this.cancel();
      await Promise.race([running, new Promise((r) => setTimeout(r, 5000))]);
    }
    this.acting = false;
    if (first !== "timeout") return first;
    return { ok: false, message: `${a.action} took too long (over ${Math.round(timeoutMs / 1000)} s) and was stopped${this.wild ? this.gotTo(a, from) : ""}` };
  }

  /** Where a walk that ran out of time has got to: told only that it took too long, people gave up the way home (haiku-4b, 2026-12-29). */
  private gotTo(a: Action, from: Vec3): string {
    if (a.action !== "go_to" && a.action !== "explore" && a.action !== "go_to_player") return "";
    const me = this.bot.entity.position, off = a.action === "go_to" ? Math.round(Math.hypot(a.x - me.x, a.z - me.z)) : undefined;
    return `; you are at ${Math.floor(me.x)} ${Math.round(me.y)} ${Math.floor(me.z)}${off === undefined ? "" : `, ${off} blocks from there`}: ${me.distanceTo(from) < STUCK_BLOCKS ? this.wild!.gaveUp(Math.round(me.y - from.y)) : "you can go on from here"}`;
  }

  /** A leg of a long walk that set out under the sky, and stays there. */
  private underSky = false;
  private dark(p: Vec3): boolean { const b = this.bot.blockAt(p.offset(0, 0.2, 0)); return !!b && isDark(b); }

  /** Feet fit at (x, y, z): on a solid block, the feet's block clear (or a carpet) and the head's clear. */
  private standable(x: number, y: number, z: number): boolean {
    const at = (dy: number) => this.bot.blockAt(new Vec3(Math.floor(x), Math.floor(y) + dy, Math.floor(z)));
    const feet = at(0);
    return at(-1)?.boundingBox === "block" && (feet?.boundingBox === "empty" || !!feet?.name.endsWith("carpet")) && at(1)?.boundingBox === "empty";
  }

  /** One can stand right beside (x, y, z), at its height: a wall is walked to at its foot, not its top. */
  private footOf(x: number, y: number, z: number): boolean {
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => this.standable(x + dx, y, z + dz));
  }

  /**
   * Why one cannot stand at a spot close by underground: the gap one just dug is meant, not the hill above it. Said before
   * any step, or before climbing out of the hole one stands in: Ines dug at a cave's wall for ten minutes and each step
   * into the gap became a walk to the hilltop (haiku-3, day 7, 2026-12-29).
   */
  private noRoom({ x, y, z }: { x: number; y: number; z: number }): string | undefined {
    const b = this.bot, eyes = b.entity.position.offset(0, 1.62, 0);
    if (b.blockAt(eyes)?.name === "water" || b.entity.position.distanceTo(new Vec3(x + 0.5, y, z + 0.5)) >= 5) return undefined;
    const [feet, head] = [0, 1].map((up) => b.blockAt(new Vec3(Math.floor(x), Math.floor(y) + up, Math.floor(z))));
    const full = [feet, head].find((q) => q?.boundingBox === "block" && !q.name.endsWith("carpet"));
    if (!full || (full === feet && this.footOf(x, y, z))) return undefined;
    try { if (y >= groundY(b, Math.floor(x), Math.floor(z)) - 1) return undefined; } catch { return undefined; } // not loaded yet
    return `there is no room to stand at ${x} ${y} ${z}: ${full.name} fills ${full.position.x} ${full.position.y} ${full.position.z}, and a body is two blocks high`;
  }

  /**
   * Goes toward a goal for at most ms; stops where it got to and says whether it got there. Never throws.
   * Not mineflayer-pathfinder's goto(): it settles at the first search slice that returns an empty partial
   * path, and a goal straight above or below gives empty ones until the search finds the way round (from
   * the hall, the library over it took 33 slices, so 62 of 68 walks into it ended where they began,
   * 2026-12-19). This waits for the search's verdict.
   *
   * A walk is ended with setGoal(null), never pathfinder.stop(): that only asks it to stop at the next step of its path,
   * and with no path the request stays and drops the next goal, so after one walk ran out of time every later one stood
   * still until its own time was up (founders, 2026-12-28).
   */
  private walk(want: InstanceType<typeof goals.Goal>, ms: number): Promise<boolean> {
    const b = this.bot;
    // A walk to the same spot that is still going on (past its period, toward the bell's room) is joined, not
    // started again: a new goal throws away the path search, which across the campus's floors takes 20 s or more.
    const cur = b.pathfinder.goal as InstanceType<typeof goals.Goal> | null;
    const going = cur instanceof goals.GoalNear && want instanceof goals.GoalNear && cur.x === want.x && cur.y === want.y && cur.z === want.z && cur.rangeSq === want.rangeSq;
    const goal = going ? cur : want;
    return new Promise((resolve) => {
      let settled = false, bobs = 0;
      this.walkEnd = "stopped";
      const there = () => goal.isEnd(b.entity.position.floored() as never); // the pathfinder asks it of a position too
      const done = (reached: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        b.off("goal_reached", reached_);
        b.off("path_update", update);
        b.off("path_stop", stopped);
        b.off("goal_updated", replaced);
        resolve(reached);
      };
      const reached_ = () => done(true);
      const update = (r: { status: string }) => {
        if (r.status !== "noPath" && r.status !== "timeout") return;
        // Treading water one bobs: under its top for a moment there is no way out, and a moment later there is.
        if (this.wild && r.status === "noPath" && (b.entity as { isInWater?: boolean }).isInWater && bobs++ < 5) { setTimeout(() => { if (!settled) b.pathfinder.setGoal(goal); }, 170); return; }
        this.walkEnd = r.status === "noPath" ? "no way on from there" : "the way took too long to find";
        done(there());
        b.pathfinder.setGoal(null);
      };
      const stopped = () => done(there());
      const replaced = (g: unknown) => { if (g !== goal) done(there()); };
      const timer = setTimeout(() => {
        this.walkEnd = this.keepWalking ? "still walking there" : "out of time";
        done(there());
        if (!this.keepWalking) b.pathfinder.setGoal(null);
      }, ms);
      if (!going) b.pathfinder.setGoal(goal);
      b.on("goal_reached", reached_);
      b.on("path_update", update);
      b.on("path_stop", stopped);
      b.on("goal_updated", replaced);
    });
  }

  /** A walk that may dig, through natural ground alone and never beside water or lava, or near a bed, a chest or a workplace. */
  private async tunnel(goal: InstanceType<typeof goals.Goal>, ms: number): Promise<boolean> {
    const homes = this.scan((n) => /_bed$|^(chest|furnace|crafting_table)$/.test(n), 24, 12), moves = wildMoves(this.bot);
    moves.canDig = true;
    for (const b of this.mc.blocksArray) if (!GROUND.test(b.name) || b.name === "farmland") moves.blocksCantBreak.add(b.id);
    moves.exclusionAreasStep.push((b) => (b.name === "water" ? 100 : 0));
    moves.exclusionAreasBreak.push((b) => (homes.some((h) => h.distanceTo(b.position) < 6) ? 100 : 0));
    this.bot.pathfinder.setMovements(moves);
    try { return await this.walk(goal, ms); } finally { this.bot.pathfinder.setMovements(this.moves!); }
  }

  /** In the open world, the legs of a long walk (Wild.toward); how far off it still is when they ended too far for the last
   *  stretch, 0 when that can begin. */
  private async legsTo(to: { x: number; z: number }): Promise<number> {
    if (!this.wild) return 0;
    const off = () => Math.round(Math.hypot(to.x - this.bot.entity.position.x, to.z - this.bot.entity.position.z));
    if (off() > LEG_BLOCKS) await this.wild.toward(to, LEG_BLOCKS);
    this.walkMs = Math.max(1000, this.endsAt - Date.now());
    return off() > LEG_BLOCKS + 4 ? off() : 0;
  }
  private farWords(): string { return this.endsAt - Date.now() < 3000 ? "going on takes you nearer" : "the way is blocked, go round it"; }

  /**
   * Steps aside from whoever it stopped against: bodies pass through one another, and walks to one door ended with
   * several in the same block (four of nine in classroom 1, the campus run of 2026-12-22). To the nearest free cell in
   * plain view on the same floor, in the same room, a pace from everyone; where there is none it stays.
   */
  private async stepAside(): Promise<void> {
    const b = this.bot, me = b.entity.position, y = Math.floor(me.y + 0.01);
    const rest = Object.values(b.players).filter((p) => p.username !== b.username && p.entity && p.gamemode !== SPECTATOR).map((p) => p.entity!.position);
    const free = (x: number, z: number) => rest.every((p) => Math.abs(p.y - me.y) > 1.5 || Math.hypot(p.x - x, p.z - z) >= PACE);
    if (free(me.x, me.z)) return;
    const eye = { x: me.x, y: me.y + EYE, z: me.z }, solid = (x: number, h: number, z: number) => b.blockAt(new Vec3(x, h, z))?.boundingBox === "block";
    const cells: { x: number; z: number; d: number }[] = [];
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) {
      const x = Math.floor(me.x) + dx, z = Math.floor(me.z) + dz;
      if (!this.standable(x, y, z) || !free(x + 0.5, z + 0.5) || !(this.sameRoom?.(me, { x, y, z }) ?? true)) continue;
      if (solidBlocksOnLine(eye, { x: x + 0.5, y: eye.y, z: z + 0.5 }, solid) === 0) cells.push({ x, z, d: Math.hypot(x + 0.5 - me.x, z + 0.5 - me.z) });
    }
    const to = cells.sort((a, c) => a.d - c.d)[0];
    if (to) await this.walk(new goals.GoalNear(to.x, y, to.z, 0), 2500);
  }

  private planner?: Moves;

  /** A goal within range of a spot, guided by the routes when the spot is a room's entry. */
  private goalNear(x: number, y: number, z: number, range: number): InstanceType<typeof goals.GoalNear> {
    return this.routes?.goal(x, y, z, range) ?? new goals.GoalNear(x, y, z, range);
  }

  /**
   * The way between two spots as this body's pathfinder plans a walk (walkingOnly), without moving: the cells a
   * person's trail and the signs on the way are drawn along (src/sim/kit.ts). Searched in slices with the event
   * loop free between them, for at most ms; a search that runs out gives the way to the nearest it got.
   */
  async pathBetween(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, ms = 3000): Promise<{ x: number; y: number; z: number }[] | undefined> {
    const b = this.bot;
    this.planner ??= walkingOnly(new Movements(b));
    const search = b.pathfinder.getPathFromTo(this.planner, new Vec3(from.x, from.y, from.z), this.goalNear(to.x, to.y, to.z, 1), { timeout: ms, tickTimeout: 10 });
    let last: { status: string; path: { x: number; y: number; z: number }[] } | undefined;
    for (const { result } of search) {
      last = result;
      if ((result.status as string) !== "partial") break;
      await new Promise((r) => setImmediate(r));
    }
    if (!last || last.status === "noPath") return undefined;
    return [{ x: Math.floor(from.x), y: Math.floor(from.y), z: Math.floor(from.z) }, ...last.path.map((p) => ({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) }))];
  }

  /** Stops whatever the body is doing (a walk going on past its action): before it is moved, or as it leaves. */
  halt(): void { this.cancel(); }

  private cancel(): void {
    const b = this.bot;
    b.pathfinder.setGoal(null);
    b.stopDigging();
    b.clearControlStates();
  }

  /** How many of an item it holds. */
  count(item: string): number {
    return this.bot.inventory.items().filter((i) => i.name === item).reduce((s, i) => s + i.count, 0);
  }

  private player(name: string) {
    const p = this.bot.players[name]?.entity;
    if (!p) throw new Error(`${name} is not in sight`);
    return p;
  }

  /** Puts one block into one slot of a pad: walks to the slot, digs out what is there, places. */
  /** lenient: a slot that already holds the block is fine, as when place_pattern lays the whole pad. */
  private async placeAt(pad: Pad, block: string, slot: number, lenient = false): Promise<string> {
    const b = this.bot;
    const at = pad.slot(slot);
    const item = this.mc.itemsByName[block];
    if (!item || this.count(block) < 1) throw new Error(`you have no ${block}`);
    if (b.blockAt(at)?.name === block) {
      if (lenient) return `slot ${slot} already holds ${block}`;
      throw new Error(slotAlreadyHolds(pad.read(b), slot, block));
    }
    const stand = pad.standFor(slot);
    if (b.entity.position.distanceTo(stand) > 1.5) await this.walk(new goals.GoalNear(stand.x, stand.y, stand.z, 1), this.walkMs);
    const there = b.blockAt(at);
    if (there && there.name !== "air") {
      if (!b.canDigBlock(there)) throw new Error(`slot ${slot} is out of reach`);
      await b.dig(there, true);
    }
    const floor = b.blockAt(at.offset(0, -1, 0));
    if (!floor) throw new Error(`slot ${slot} is out of sight`);
    await b.equip(item.id, "hand");
    try {
      await b.placeBlock(floor, new Vec3(0, 1, 0));
    } catch {
      // The server sometimes refuses a placement from the edge of the stand spot, and then every
      // retry from there (2026-12-05, one student of four, slot 4 of 9): step onto it and try once more.
      await this.walk(new goals.GoalNear(stand.x, stand.y, stand.z, 0), this.walkMs);
      await new Promise((r) => setTimeout(r, 300));
      await b.placeBlock(floor, new Vec3(0, 1, 0));
    }
    if (b.blockAt(at)?.name !== block) throw new Error(`the ${block} did not stay in slot ${slot}`);
    return `you put ${block} in slot ${slot}`;
  }

  /** An action in the open world, and before it whatever keeps one from moving: what grew round one, a hole. */
  private async runWild(wild: Wild, a: Action): Promise<ActionResult> {
    const still = a.action === "say" || a.action === "wait";
    const broke = still ? undefined : await wild.breakFree(), out = await wild.outOfHole(a);
    const r = await wild.outOfCave(a, await this.run(a));
    const first = [broke && `you broke away the ${broke} that had closed round you`, out && "you climbed out of the hole"].filter(Boolean);
    return first.length ? { ...r, message: `${first.join("; ")}; ${r.message}` } : r;
  }

  private async run(a: Action): Promise<ActionResult> {
    const b = this.bot;
    switch (a.action) {
      case "explore":
      case "hunt":
      case "plant":
      case "build":
      case "dig":
      case "look":
      case "sleep":
      case "breed":
      case "milk":
      case "hit": {
        const done = this.wild?.run(a);
        if (!done) throw new Error(`you cannot ${a.action} here`);
        return done;
      }
      case "combine":
      case "raise_child":
        throw new Error("the world answers these (src/sim/village-rules.ts), not the body");
      case "say":
        await this.face(addressee(a.text, this.others()));
        b.chat(a.text);
        if (!this.hearing) return { ok: true, message: `you said "${a.text}"` };
        { const heard = this.hearers(); return { ok: true, message: heardMessage(a.text, heard), heard }; }
      case "wait":
        if (this.wild) return this.wild.wait(a.seconds);
        await new Promise((r) => setTimeout(r, a.seconds * 1000));
        return { ok: true, message: `you waited ${a.seconds} s` };
      case "go_to": {
        // Models invent coordinates, the height most of all: a y in the air or underground sent the
        // pathfinder searching until the action timed out. Unless a body can stand at (x, y, z) (a floor
        // of a building, under its roof), walk to the ground at (x, z) instead, for a bounded time, and
        // say where the walk ended.
        const { x, z } = a;
        let y = a.y, note = "";
        try {
          const ground = groundY(b, Math.floor(x), Math.floor(z)) + 1;
          const beside = this.wild && this.footOf(x, y, z);
          if (!this.standable(x, y, z) && !beside && Math.abs(y - ground) > 2) { note = ` (the ground there is at y ${ground}, not ${a.y})`; y = ground; }
        } catch { /* not loaded yet: keep the y given */ }
        const far = await this.legsTo({ x, z });
        if (far) return { ok: false, message: `you have not reached ${x} ${y} ${z} yet, it is ${far} blocks from here: ${this.farWords()}` };
        await this.walk(this.goalNear(x, y, z, 1), this.walkMs);
        const left = b.entity.position.distanceTo(new Vec3(x, y, z));
        if (left > 2.5) return { ok: false, message: `you could not reach ${x} ${y} ${z}${note}; you stopped ${Math.round(left)} blocks away (${this.walkEnd})` };
        await this.stepAside();
        return { ok: true, message: `you reached ${x} ${y} ${z}${note}` };
      }
      case "go_to_player": {
        const far = await this.legsTo(this.player(a.player).position);
        if (far) return { ok: false, message: `you have not reached ${a.player} yet, ${far} blocks from here: ${this.farWords()}` };
        const p = this.player(a.player).position;
        if (!(await this.walkUpTo(a.player)))
          return { ok: false, message: `you could not reach ${a.player}; you stopped ${Math.round(b.entity.position.distanceTo(this.player(a.player).position))} blocks away${this.wild?.between(this.player(a.player).position.offset(0, 1, 0)) ?? ""}` };
        await this.stepAside();
        await this.face(a.player);
        return { ok: true, message: `you are next to ${a.player}` };
      }
      case "collect": {
        // An item names the blocks that drop it (cobblestone: stone); a block names itself (src/world/grounds.ts).
        const kinds = this.wild ? this.wild.kinds(a.block) : [...new Set([...(this.mc.blocksByName[a.block] ? [a.block] : []), ...blocksFor(a.block)])];
        if (!kinds.length) throw new Error(`there is no block called ${a.block}`);
        // As a person fells a tree: within reach of the ground first (top logs cost a long climb
        // through leaves), then the nearest column to the end, bottom up, before the next one.
        const me = b.entity.position, feet = me.y;
        const flat = (p: Vec3) => Math.round(Math.hypot(p.x - me.x, p.z - me.z));
        // A column another agent is felling is theirs: two agents on one tree race for its logs and
        // one comes back empty-handed, so each takes a free column first. Every body of a run lives
        // in this process, so the claims are shared.
        const col = (p: Vec3) => `${p.x},${p.z}`;
        const taken = (p: Vec3) => Number((claims.get(col(p)) ?? b.username) !== b.username);
        // Only a block one can get at, a face open to the air or to leaves (a trunk in its crown): the stone under
        // one's feet was the nearest "cobblestone", and a walk toward it ran out of time (the smoke check, 2026-12-21).
        const open = (p: Vec3) => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([dx, dy, dz]) => {
          const n = b.blockAt(p.offset(dx, dy, dz));
          return n?.boundingBox === "empty" || !!n?.name.endsWith("_leaves");
        });
        // Only what one can get with what one holds: a walk to stone with bare hands is a walk for nothing.
        if (this.wild && a.block === "water") throw new Error("water cannot be gathered by hand, only in a bucket, and nobody here needs to drink");
        this.wild?.canGather(kinds);
        const range = this.wild ? LANDMARK_BLOCKS : 32, found = this.scan((n) => kinds.includes(n), range, 12).filter((p) => open(p) && (this.wild?.ripe(p) ?? true));
        const fellHigh = async (): Promise<ActionResult> => {
          const gives = kinds.flatMap((k) => this.wild!.drops(k)), held = () => gives.reduce((s, i) => s + this.count(i), 0), before = held(), n = await this.wild!.fellHigh(found, a.count);
          if (n === undefined) return { ok: false, message: `every ${a.block} in sight is too high up to reach from the ground, and you hold too little earth or stone to pile up under one: a few dirt or cobblestone would do` };
          return n ? { ok: held() > before, message: `you piled up under the tree, cut ${n} ${a.block} and took the pile down again; you got ${held() - before}` } : { ok: false, message: `every ${a.block} in sight is too high up to reach: look for another tree` };
        };
        if (this.wild && found.length && !found.some((p) => this.wild!.inReach(p))) return await fellHigh();
        // Nothing of a building is broken: walls, floors, furniture and roof stay (Álvaro, 2026-12-21).
        const outside = found.filter((p) => !this.inBuilding?.(p) && (this.wild?.inReach(p) ?? true));
        if (found.length && !outside.length) throw new Error(`every ${a.block} within 32 blocks is part of a building, and nothing of a building is broken: gather in the grounds outside`);
        const targets = outside
          .sort((p, q) => Number(p.y > feet + 3) - Number(q.y > feet + 3) || taken(p) - taken(q) || flat(p) - flat(q) || p.x - q.x || p.z - q.z || p.y - q.y)
          .slice(0, a.count)
          .map((p) => b.blockAt(p)).filter((x): x is NonNullable<typeof x> => !!x);
        const near = this.wild && targets.length && targets.some((t) => flat(t.position) < NEAR_BLOCKS) ? this.wild.gettable(outside).filter((n) => n.atFeet || !this.wild!.underfoot(kinds)) : undefined;
        if (near?.length) targets.splice(0, targets.length, ...near.slice(0, a.count).map((n) => b.blockAt(n.at)!));
        if (this.wild?.underfoot(kinds) && (near ? !near.length : !targets.length) && this.scan((n) => kinds.includes(n), 8, 12).length) {
          const n = await this.wild.digDown(kinds, a.count);
          return n ? { ok: true, message: `you dug steps down into the ground and got ${n} of what ${a.block} gives` } : { ok: false, message: `the ${a.block} near you lies under the ground, and you found nowhere to dig down to it` };
        }
        // Ore that shows and that no walk leads to: one with a pick digs to it.
        const digThere = async (): Promise<ActionResult> => {
          const gives = kinds.flatMap((k) => this.wild!.drops(k)), before = Object.fromEntries(gives.map((i) => [i, this.count(i)]));
          const n = await this.wild!.digTo(outside, a.count), got = Object.keys(before).flatMap((i) => this.count(i) > before[i] ? [`${this.count(i) - before[i]} ${i}`] : []);
          if (n) return { ok: got.length > 0, message: got.length ? `you collected ${got.join(" and ")}, digging your way to it` : `you dug your way to ${n} ${a.block}, but what fell lies out of your reach` };
          return { ok: false, message: `you see ${a.block} ${Math.round(outside[0].distanceTo(me))} blocks ${directionTo(me, outside[0])}, and found no way to dig to it from here` };
        };
        const digs = this.wild?.hasPick() && !a.block.endsWith("_log");
        if (near && !near.length && digs) return await digThere();
        if (near && !near.length) return a.block.endsWith("_log") ? await fellHigh() : { ok: false, message: `you see ${a.block} ${Math.round(targets[0].position.distanceTo(me))} blocks ${directionTo(me, targets[0].position)}, but there is no way to it on foot: only by digging` };
        // Seven looked for ripe wheat 25 times in two days and were told there was none, standing in it (haiku-3, 2026-12-29).
        const growing = !found.length && this.wild ? this.scan((n) => kinds.includes(n), range, 12).filter((p) => !this.wild!.ripe(p)) : [];
        if (growing.length) return { ok: false, message: `the ${a.block} in sight is still growing, ${growing.length === 1 ? "one plant" : `${growing.length} plants`}: the nearest is ${this.wild!.grown(growing[0])} grown, and it is of use only when ripe` };
        if (!targets.length) throw new Error(nothingNear(a.block, range));
        const items = [...new Set(this.wild ? kinds.flatMap((k) => this.wild!.drops(k)) : kinds.map(dropOf))], held = () => Object.fromEntries(items.map((i) => [i, this.count(i)]));
        const mine = [...new Set(targets.map((t) => col(t.position)))].filter((k) => !claims.has(k));
        for (const k of mine) claims.set(k, b.username);
        try {
          const before = held(), dug: Vec3[] = [], broke: { block: string; x: number; y: number; z: number }[] = [];
          // Walk within reach, dig, then step to the drops. Not mineflayer-collectblock: it paths
          // onto each drop, and a drop under the rest of the trunk has no standing room, so its
          // search ran until the action timed out.
          let missed = 0;
          for (const target of targets) {
            if (this.wild && missed === 2) break; // what one hoped to walk to is not to be walked to
            const block = b.blockAt(target.position);
            if (!block || !kinds.includes(block.name)) continue; // "cobblestone" names stone: the kinds, not the word asked for
            const from = near?.find((n) => n.at.equals(block.position))?.from;
            if (from) { if (!b.canDigBlock(block)) await this.walk(new goals.GoalNear(from.x, from.y, from.z, 0), 15_000); }
            else await this.legsTo(block.position);
            if (!b.canDigBlock(block)) await this.walk(new goals.GoalNear(block.position.x, block.position.y, block.position.z, 2), 15_000);
            missed = b.canDigBlock(block) ? 0 : missed + 1;
            if (digs && !dug.length && !b.canDigBlock(block)) break; // no walk leads there: the turn's time is for digging
            if (this.wild) await this.wild.tool(block);
            if (b.canDigBlock(block)) { await b.dig(block, true); dug.push(block.position); broke.push({ block: block.name, x: block.position.x, y: block.position.y, z: block.position.z }); if (this.wild) { if (block.name.endsWith("_log")) await this.wild.standUnder(block.position); await this.wild.pickUp(block.position); } }
          }
          // Only what this agent's own digging dropped: a neighbour's drops are theirs to pick up.
          const mineDrops = () => Object.values(b.entities)
            .filter((e) => e.name === "item" && e.position.distanceTo(b.entity.position) < 6 && dug.some((p) => Math.hypot(e.position.x - p.x - 0.5, e.position.z - p.z - 0.5) < 2))
            .sort((p, q) => p.position.distanceTo(b.entity.position) - q.position.distanceTo(b.entity.position));
          // The drops land and the pickup arrives later on a busy server: a log cut and left lying came back as
          // "you collected 0 oak_log" (the smoke check, 2026-12-21), so each is waited for, 2 s at most.
          const gotAny = () => items.some((i) => this.count(i) > before[i]);
          const until = async (ok: () => boolean) => { for (let i = 0; i < 20 && dug.length && !ok(); i++) await new Promise((r) => setTimeout(r, 100)); };
          await until(() => gotAny() || mineDrops().length > 0);
          // To the drop's column at one's own height: a drop still in the air (a block's height up as it pops out)
          // made a goal no one standing could reach.
          for (const d of mineDrops()) if (d.isValid) await this.walk(new goals.GoalNear(d.position.x, this.wild ? d.position.y : b.entity.position.y, d.position.z, 1), 3_000);
          await until(gotAny);
          // Where the open faces ran out one goes on into the rock.
          if (this.wild?.underfoot(kinds) && dug.length < a.count) await this.wild.digDown(kinds, a.count - dug.length);
          const after = held(), got = items.map((i) => [i, after[i] - before[i]] as const).filter(([, n]) => n > 0);
          if (!got.length && dug.length && this.wild) return { ok: false, message: `you broke ${dug.length} ${kinds.join(" or ")}, ${LUCKY_DROPS[a.block] ? `and none gave ${a.block} this time: it is a matter of luck` : Object.values(LUCKY_DROPS).some((from) => from.includes(a.block)) ? "and nothing fell from it this time: it is a matter of luck" : "but what fell lies out of your reach"}`, gathered: broke };
          if (!dug.length && digs) return await digThere();
          if (!dug.length && this.wild) return { ok: false, message: `you could not get within reach of any ${a.block}: ${this.walkEnd}` };
          return { ok: got.length > 0, message: `you collected ${got.length ? got.map(([i, n]) => `${n} ${i}`).join(" and ") : `0 ${a.block}`}`, gathered: broke };
        } finally { for (const k of mine) claims.delete(k); }
      }
      case "give": {
        const item = this.mc.itemsByName[a.item];
        if (!item) throw new Error(`there is no item called ${a.item}`);
        const have = this.count(a.item);
        if (have < a.count) throw new Error(`you have only ${have} ${a.item}`);
        const p = this.player(a.player).position;
        const dropped = this.wild && !this.wild.canWalkTo(a.player) ? await this.wild.dropTo(a.player, item.id, a.count) : undefined;
        if (dropped) return { ok: dropped.ok, message: `you dropped ${a.count} ${a.item} down to ${a.player}${dropped.how}` };
        if (!(await this.walkUpTo(a.player)))
          throw new Error(`you could not get within reach of ${a.player}${this.wild?.between(this.player(a.player).position.offset(0, 1, 0)) ?? ""}`);
        await this.stepAside();
        await b.lookAt(this.player(a.player).position.offset(0, 1.6, 0));
        if (this.handOver) {
          this.handOver(a.player, a.item, a.count);
          return { ok: true, message: `you handed ${a.count} ${a.item} to ${a.player}` };
        }
        await b.toss(item.id, null, a.count);
        return { ok: true, message: `you threw ${a.count} ${a.item} to ${a.player}` };
      }
      case "whisper":
        if (!b.players[a.player]) throw new Error(`${a.player} is not in this world`);
        if (this.hearing?.whisperRadius !== undefined) {
          const to = b.players[a.player].entity, d = to ? to.position.distanceTo(b.entity.position) : Infinity;
          if (d > this.hearing.whisperRadius) throw new Error(`${a.player} is too far away to whisper to (${Number.isFinite(d) ? `${Math.round(d)} blocks` : "out of sight"}; go closer first)`);
        }
        await this.face(a.player);
        b.whisper(a.player, a.text);
        return { ok: true, message: `you whispered to ${a.player}: "${a.text}"` };
      case "place": {
        const item = this.mc.itemsByName[a.block];
        if (!item || this.count(a.block) < 1) throw new Error(`you have no ${a.block}`);
        if (this.wild && a.block.endsWith("_bed")) return this.wild.placeBed(a.block);
        const ref = this.placeSpot((p) => !this.wild?.standing(p));
        if (!ref && this.wild) return this.wild.placeUnder(a.block);
        if (!ref) throw new Error("there is no free spot next to you to place it");
        await b.equip(item.id, "hand");
        await b.placeBlock(ref, new Vec3(0, 1, 0));
        const p = ref.position.offset(0, 1, 0);
        return { ok: true, message: `you placed ${a.block} at ${p.x} ${p.y} ${p.z}` };
      }
      case "place_at": {
        const pad = Pad.nearest(this.pads, b.entity.position);
        if (!pad) throw new Error("there is no pad near you");
        return { ok: true, message: await this.placeAt(pad, a.block, a.slot) };
      }
      case "place_pattern": {
        const pad = Pad.nearest(this.pads, b.entity.position);
        if (!pad) throw new Error("there is no pad near you");
        if (a.blocks.length > pad.n) throw new Error(`the pad has ${pad.n} slots, and you gave ${a.blocks.length} blocks`);
        for (const [i, block] of a.blocks.entries()) if (block !== "empty" && !this.mc.itemsByName[block]) throw new Error(`there is no block called ${block} (slot ${i + 1})`);
        // Check the whole pattern can be laid before laying any of it.
        const need: Record<string, number> = {};
        for (const block of a.blocks) if (block !== "empty") need[block] = (need[block] ?? 0) + 1;
        for (const [block, n] of Object.entries(need)) if (this.count(block) < n) throw new Error(`you have only ${this.count(block)} ${block}, and the pattern needs ${n}`);
        let laid = 0;
        for (const [i, block] of a.blocks.entries()) {
          if (block === "empty") continue;
          await this.placeAt(pad, block, i + 1, true);
          laid++;
        }
        return { ok: true, message: `you laid ${laid} blocks on slots 1 to ${a.blocks.length}` };
      }
      case "note":
        throw new Error("a notebook is kept by the runner, not the body");
      case "done":
        throw new Error("the runner ends an agent's part, not the body");
      case "study":
      case "restart_quest":
        throw new Error("the team project is the runner's (src/sim/project.ts), not the body's");
      case "press": // the name tag records the press (src/world/beacons.ts reads it from the log)
        return { ok: true, message: "you pressed the button on your name tag" };
      case "pay":
      case "buy": // the runner's economy handles these (src/sim/economy.ts); a body has no money
        return { ok: false, message: "there is no money here" };
      case "save_skill":
      case "use_skill":
        throw new Error("skills are kept by the runner, not the body");
      case "go_to_room":
        throw new Error("the runner walks a body into a room, as a go_to");
      case "eat": {
        const item = this.mc.itemsByName[a.item];
        if (!item || this.count(a.item) < 1) throw new Error(`you have no ${a.item}`);
        if (!this.mc.foodsByName[a.item] && !(this.wild && a.item === "milk_bucket")) throw new Error(`${a.item} cannot be eaten`);
        if (b.food >= 20) throw new Error("you are not hungry");
        await b.equip(item.id, "hand");
        const before = b.food, had = this.count(a.item);
        await b.consume();
        // consume() can end before the bite does, and the server tells the new bar a moment later still: told "food is now
        // 3/20" with the mutton in hand, Rosa took the eating for undone (haiku-two-b, day 9, 2026-12-30).
        for (let i = 0; i < 80 && (b.food <= before || this.count(a.item) >= had); i++) await new Promise((r) => setTimeout(r, 50));
        return { ok: true, message: `you ${a.item === "milk_bucket" ? "drank" : "ate"} ${a.item}; food is now ${b.food}/20` };
      }
      case "store":
      case "take":
      case "look_in_chest": {
        const chestAt = this.scan((n) => n === "chest", 16, 6)[0];
        const chest = chestAt ? b.blockAt(chestAt) : null;
        if (!chest) throw new Error("there is no chest within 16 blocks");
        if (!(await this.walk(new goals.GoalNear(chest.position.x, chest.position.y, chest.position.z, 2), this.walkMs))) throw new Error("you could not get within reach of the chest");
        const box = await b.openContainer(chest);
        await new Promise((r) => setTimeout(r, 400)); // the chest's contents arrive just after it opens
        let moved = 0;
        const had = "item" in a ? this.count(a.item) : 0;
        try {
          if (a.action !== "look_in_chest") {
            const item = this.mc.itemsByName[a.item];
            if (!item) throw new Error(`there is no item called ${a.item}`);
            const there = a.action === "store" ? this.count(a.item) : box.containerItems().reduce((n, it) => n + (it.name === a.item ? it.count : 0), 0);
            if (!there) throw new Error(a.action === "store" ? `you have no ${a.item} to store` : `there is no ${a.item} in the chest: it holds ${[...new Set(box.containerItems().map((it) => it.name))].join(", ") || "nothing"}`);
            moved = Math.min(a.count, there);
            if (a.action === "store") await box.deposit(item.id, null, moved);
            else await box.withdraw(item.id, null, moved);
          }
          const inside: Record<string, number> = {};
          for (const it of box.containerItems()) inside[it.name] = (inside[it.name] ?? 0) + it.count;
          const contents = Object.entries(inside).map(([k, v]) => `${k} x${v}`).join(", ") || "nothing";
          const did = a.action === "store" ? `you stored ${moved} ${a.item}; ` : a.action === "take" ? `you took ${moved} ${a.item}; ` : "";
          // Two chests in one room, spoken of only as "the chest", had eight people looking for loaves that were in the other (2026-12-29).
          const { x, y, z } = chest.position;
          return { ok: true, message: `${did}the chest${this.wild ? ` at ${x} ${y} ${z}` : ""} holds ${contents}` };
        } finally {
          box.close();
          // The pack hears of it a moment later: one who took 8 loaves saw 1, and told everyone (2026-12-29).
          for (let i = 0; i < 20 && "item" in a && Math.abs(this.count(a.item) - had) < moved; i++) await new Promise((r) => setTimeout(r, 50));
        }
      }
      case "craft": {
        const item = this.mc.itemsByName[a.item];
        if (!item) throw new Error(`there is no item called ${a.item}`);
        // A recipe that needs a table is crafted at the nearest one within TABLE_BLOCKS, walked to: a maker standing in its
        // team room 4.4 blocks from the table was told there was none near (campus project, 2026-12-20).
        const me = b.entity.position;
        const tableAt = b.recipesFor(item.id, null, 1, null)[0] ? undefined
          : this.scan((n) => n === "crafting_table", TABLE_BLOCKS, 2).sort((p, q) => p.distanceTo(me) - q.distanceTo(me))[0];
        const table = tableAt ? b.blockAt(tableAt) : null;
        if (table && me.distanceTo(table.position) > 3.5 && !(await this.walk(new goals.GoalNear(table.position.x, table.position.y, table.position.z, 2), this.walkMs)))
          throw new Error("you could not get within reach of the crafting_table");
        const recipe = b.recipesFor(item.id, null, 1, table ?? null)[0];
        if (!recipe) throw new Error(`you cannot craft ${a.item} with what you have${table ? "" : ` (no crafting_table within ${TABLE_BLOCKS} blocks)`}`);
        const before = this.count(a.item);
        await this.craftAt(recipe, Math.ceil(a.count / recipe.result.count), table);
        const made = this.count(a.item) - before;
        if (made < 1) throw new Error(`the craft of ${a.item} did not go through`);
        return { ok: true, message: `you crafted ${made} ${a.item}` };
      }
      case "smelt": return this.smelt(a.item, a.count);
    }
  }

  /**
   * Crafts a recipe `times` over, in the inventory's own grid or at a table, one click at a time, each awaited until
   * the window has settled. Mineflayer's own craft clicks before the server has answered the last click, and the
   * server's answers overwrote the clicks it had already made in its copy: at a table it made nothing, and in the hand
   * it left the copy out of step with the server ("you cannot craft wooden_pickaxe with what you have" on every
   * team's quest 2, run 20261221-170102).
   */
  private async craftAt(recipe: CraftRecipe, times: number, table: ReturnType<Bot["blockAt"]>): Promise<void> {
    const b = this.bot as Bot & { _syncWindow(w: unknown): Promise<void> };
    let w = b.inventory;
    if (table) {
      const opened = new Promise<typeof w>((res) => b.once("windowOpen", res));
      await b.activateBlock(table);
      w = await opened;
    }
    const width = table ? 3 : 2, grid = width * width;
    // Settled: the whole window asked for and nothing more heard of it for QUIET_MS, as Paper sends a grid's result
    // again a tick after a click, and an answer to an earlier click can arrive after the request for the whole window.
    let heard = 0;
    const hear = (p: { windowId: number }) => { if (p.windowId === w.id) heard = Date.now(); };
    b._client.on("window_items", hear);
    b._client.on("set_slot", hear);
    const settle = async () => {
      await b._syncWindow(w);
      while (Date.now() - heard < QUIET_MS) await new Promise((r) => setTimeout(r, 20));
    };
    const click = async (slot: number, button: number, mode: number) => { await b.clickWindow(slot, button, mode); await settle(); };
    const cells: [number, number][] = recipe.inShape
      ? recipe.inShape.flatMap((row, y) => row.map((ing, x): [number, number] => [1 + x + width * y, ing.id])).filter(([, id]) => id !== -1)
      : (recipe.ingredients ?? []).map((ing, i): [number, number] => [1 + i, ing.id]);
    try {
      await settle();
      for (let t = 0; t < times; t++) {
        for (const [dest, id] of cells) {
          const from = w.findInventoryItem(id, null, false);
          if (!from) throw new Error(`you ran out of ${this.mc.items[id].name}`);
          await click(from.slot, 0, 0);
          await click(dest, 1, 0);
          await click(from.slot, 0, 0);
        }
        if (w.slots[0]?.type !== recipe.result.id) throw new Error("the grid did not make it");
        await click(0, 0, 1);
      }
    } finally {
      for (let slot = 1; slot <= grid; slot++) if (w.slots[slot]) await click(slot, 0, 1).catch(() => {});
      if (w !== b.inventory) b.closeWindow(w);
      b._client.off("window_items", hear);
      b._client.off("set_slot", hear);
    }
  }

  /**
   * Smelts at the nearest furnace within TABLE_BLOCKS, walked to: takes out what is done, puts in up to `n` of the
   * input with fuel enough, and waits by it until they are done or the action's time runs out; what is still in it
   * waits for the next smelt, which takes it out.
   */
  private async smelt(asked: string, n: number): Promise<ActionResult> {
    // One who says what goes in means what comes out: "smelt raw_iron".
    const item = this.wild?.cooked(asked) ?? asked;
    const b = this.bot, r = RECIPES[item], raw = this.wild?.rawFor(item);
    if (r?.at !== "furnace" && !raw) throw new Error(`${item} is not made in a furnace (it makes ${Object.keys(RECIPES).filter((k) => RECIPES[k].at === "furnace").join(", ")})`);
    const input = raw ?? Object.keys(r.from)[0];
    const at = this.scan((x) => x === "furnace", TABLE_BLOCKS, 2)[0];
    if (!at) throw new Error(`there is no furnace within ${TABLE_BLOCKS} blocks`);
    if (b.entity.position.distanceTo(at) > 3.5 && !(await this.walk(new goals.GoalNear(at.x, at.y, at.z, 2), this.walkMs)))
      throw new Error("you could not get within reach of the furnace");
    const f = await b.openFurnace(b.blockAt(at)!);
    try {
      await new Promise((res) => setTimeout(res, 300)); // the furnace's slots arrive just after it opens
      // The furnace's window holds the inventory while it is open; the body's own copy follows once it closes.
      const held = () => f.items().filter((i) => i.name === item).reduce((n, i) => n + i.count, 0);
      const before = held();
      const takeOut = async () => { if (f.outputItem()) await f.takeOutput(); };
      await takeOut();
      const put = Math.min(this.count(input), n);
      if (put > 0) {
        if (this.wild) await this.wild.stoke(f, put);
        else {
          const fuel = Math.max(0, Math.ceil(put / FUEL.smelts) - (f.fuelItem()?.count ?? 0));
          if (fuel > this.count(FUEL.item)) throw new Error(`smelting ${put} ${input} takes ${fuel} ${FUEL.item} as fuel, and you have ${this.count(FUEL.item)}`);
          if (fuel > 0) await f.putFuel(this.mc.itemsByName[FUEL.item].id, null, fuel);
        }
        await f.putInput(this.mc.itemsByName[input].id, null, put);
      } else if (!f.inputItem() && held() === before) throw new Error(`you have no ${input} to smelt, and the furnace holds none`);
      const until = Math.min(this.endsAt, Date.now() + ((f.inputItem()?.count ?? 0) * SMELT_SECONDS + 2) * 1000);
      while (Date.now() < until && (f.inputItem() || f.outputItem())) { await takeOut(); await new Promise((res) => setTimeout(res, 500)); }
      await takeOut();
      for (let i = 0; i < 10 && held() === before && !f.inputItem(); i++) await new Promise((res) => setTimeout(res, 100));
      const made = held() - before, left = f.inputItem()?.count ?? 0;
      return { ok: true, message: `you smelted ${made} ${item}${left ? `; ${left} ${input} still in the furnace: smelt again later to take it out` : ""}` };
    } finally { f.close(); }
  }

  /**
   * Positions of blocks whose name matches, within radius horizontally and dy vertically,
   * nearest first. A plain scan, not Mineflayer's findBlocks: findBlocks skips chunk sections
   * it last saw as all air, so it misses blocks the server places later (a regrown grove).
   */
  private scan(match: (name: string) => boolean, radius: number, dy: number): Vec3[] {
    const b = this.bot, me = b.entity.position.floored(), found: Vec3[] = [];
    const cache = new Map<number, boolean>();
    for (let x = -radius; x <= radius; x++)
      for (let z = -radius; z <= radius; z++) {
        if (x * x + z * z > radius * radius) continue;
        for (let y = -dy; y <= dy; y++) {
          const p = me.offset(x, y, z);
          const blk = b.blockAt(p, false);
          if (!blk) continue;
          let hit = cache.get(blk.type);
          if (hit === undefined) cache.set(blk.type, (hit = match(blk.name)));
          if (hit) found.push(p);
        }
      }
    return found.sort((p, q) => p.distanceTo(me) - q.distanceTo(me));
  }

  /** A solid block next to the agent with air above it, to place a block on. */
  private placeSpot(free: (p: Vec3) => boolean = () => true) {
    const b = this.bot;
    const feet = b.entity.position.offset(0, 0.2, 0).floored(); // on tilled soil the feet are a little under its top
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const below = b.blockAt(feet.offset(dx, -1, dz));
      const at = b.blockAt(feet.offset(dx, 0, dz));
      if (below && below.boundingBox === "block" && at && at.name === "air" && free(at.position)) return below;
    }
    return undefined;
  }

  quit(): void { this.bot.quit(); }
}

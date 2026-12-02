import mineflayer, { Bot } from "mineflayer";
import pathfinderPkg from "mineflayer-pathfinder";
import * as collectBlockPkg from "mineflayer-collectblock";
import minecraftData from "minecraft-data";
import { Vec3 } from "vec3";
import { Action } from "../../agent/actions.js";
import { ChatLine, Observation } from "../../agent/observation.js";

const { pathfinder, Movements, goals } = pathfinderPkg;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const collectBlock = (collectBlockPkg as any).plugin ?? (collectBlockPkg as any).default?.plugin;

const NOTABLE = /(_log|_ore|crafting_table|chest|furnace|water|lava|wheat|carrots|potatoes|_bed|sugar_cane|pumpkin|melon)$/;

export interface ActionResult { ok: boolean; message: string }

export interface ConnectOptions {
  username: string; host: string; port: number; version: string;
  /** Run start, so every timestamp is relative to it. */
  t0: number;
}

/** One agent's body in the Minecraft world: it perceives and acts, and knows nothing of minds. */
export class MinecraftBody {
  private inbox: ChatLine[] = [];
  private seen: string[] = [];
  private mc: ReturnType<typeof minecraftData>;
  private constructor(readonly bot: Bot, private t0: number) {
    this.mc = minecraftData(bot.version);
    const now = () => Date.now() - t0;
    bot.on("chat", (from, text) => {
      if (from !== bot.username) this.inbox.push({ from, text, t: now() });
    });
    bot.on("whisper", (from, text) => {
      if (from !== bot.username) this.inbox.push({ from, text, t: now(), private: true });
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
        .filter((p) => p.entity && p.username !== bot.username && p.entity.position.distanceTo(pos) < 6)
        .sort((a, c) => a.entity!.position.distanceTo(pos) - c.entity!.position.distanceTo(pos))[0]?.username;
      const by = near ? ` near ${near}` : "";
      if (NOTABLE.test(oldBlock.name) && newBlock.name === "air") this.note(`a ${oldBlock.name} was broken${by}`);
      else if (oldBlock.name === "air" && newBlock.name !== "air" && newBlock.name !== "fire") this.note(`a ${newBlock.name} was placed${by}`);
    });
  }

  private note(what: string): void {
    if (this.seen.length < 12) this.seen.push(what);
  }

  static connect(o: ConnectOptions): Promise<MinecraftBody> {
    return new Promise((resolve, reject) => {
      const bot = mineflayer.createBot({ host: o.host, port: o.port, username: o.username, version: o.version, auth: "offline" });
      const fail = (why: unknown) => reject(new Error(`${o.username} could not join: ${String(why)}`));
      const timer = setTimeout(() => fail("timeout after 60 s"), 60_000);
      bot.once("kicked", fail);
      bot.once("error", fail);
      bot.once("spawn", () => {
        clearTimeout(timer);
        bot.loadPlugin(pathfinder);
        bot.loadPlugin(collectBlock);
        const moves = new Movements(bot);
        moves.allowParkour = false; // fewer falls, more predictable paths
        bot.pathfinder.setMovements(moves);
        bot.pathfinder.thinkTimeout = 15_000; // the 5 s default gives up among forest leaves
        resolve(new MinecraftBody(bot, o.t0));
      });
    });
  }

  get name(): string { return this.bot.username; }

  observe(lastResult?: ActionResult): Observation {
    const b = this.bot;
    const inventory: Record<string, number> = {};
    for (const it of b.inventory.items()) inventory[it.name] = (inventory[it.name] ?? 0) + it.count;
    const nearbyBlocks: Record<string, number> = {};
    for (const p of b.findBlocks({ matching: (blk) => NOTABLE.test(blk.name), maxDistance: 16, count: 400 })) {
      const n = b.blockAt(p)?.name;
      if (n) nearbyBlocks[n] = (nearbyBlocks[n] ?? 0) + 1;
    }
    const nearbyPlayers = Object.values(b.players)
      .filter((p) => p.username !== b.username && p.entity)
      .map((p) => ({ name: p.username, distance: p.entity!.position.distanceTo(b.entity.position) }))
      .sort((a, c) => a.distance - c.distance);
    const chat = this.inbox.splice(0);
    const seen = this.seen.splice(0);
    const pos = b.entity.position;
    return {
      t: Date.now() - this.t0,
      position: { x: pos.x, y: pos.y, z: pos.z },
      health: b.health, food: b.food, timeOfDay: b.time.timeOfDay,
      inventory, nearbyBlocks, nearbyPlayers, chat, seen, lastResult,
    };
  }

  /** Runs one action. On timeout the action is cancelled and allowed to settle, so it never
   *  keeps moving the body while the next action runs. */
  async execute(a: Action, timeoutMs = 60_000): Promise<ActionResult> {
    const running = this.run(a).catch((e: Error): ActionResult => ({ ok: false, message: e.message }));
    let timer: NodeJS.Timeout | undefined;
    const timedOut = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), timeoutMs); });
    const first = await Promise.race([running, timedOut]);
    clearTimeout(timer);
    if (first !== "timeout") return first;
    this.cancel();
    await Promise.race([running, new Promise((r) => setTimeout(r, 5000))]);
    return { ok: false, message: `${a.action} took too long (over ${Math.round(timeoutMs / 1000)} s) and was stopped` };
  }

  private cancel(): void {
    const b = this.bot;
    b.pathfinder.stop();
    b.pathfinder.setGoal(null);
    b.stopDigging();
    b.clearControlStates();
    void b.collectBlock.cancelTask().catch(() => undefined);
  }

  private count(item: string): number {
    return this.bot.inventory.items().filter((i) => i.name === item).reduce((s, i) => s + i.count, 0);
  }

  private player(name: string) {
    const p = this.bot.players[name]?.entity;
    if (!p) throw new Error(`${name} is not in sight`);
    return p;
  }

  private async run(a: Action): Promise<ActionResult> {
    const b = this.bot;
    switch (a.action) {
      case "say":
        b.chat(a.text);
        return { ok: true, message: `you said "${a.text}"` };
      case "wait":
        await new Promise((r) => setTimeout(r, a.seconds * 1000));
        return { ok: true, message: `you waited ${a.seconds} s` };
      case "go_to":
        await b.pathfinder.goto(new goals.GoalNear(a.x, a.y, a.z, 1));
        return { ok: true, message: `you reached ${a.x} ${a.y} ${a.z}` };
      case "go_to_player": {
        const p = this.player(a.player).position;
        await b.pathfinder.goto(new goals.GoalNear(p.x, p.y, p.z, 2));
        return { ok: true, message: `you are next to ${a.player}` };
      }
      case "collect": {
        const type = this.mc.blocksByName[a.block];
        if (!type) throw new Error(`there is no block called ${a.block}`);
        // Blocks within reach of the ground first: a tree's top logs cost a long climb through leaves.
        const feet = b.entity.position.y;
        const targets = b.findBlocks({ matching: type.id, maxDistance: 32, count: 64 })
          .sort((p, q) => Number(p.y > feet + 3) - Number(q.y > feet + 3))
          .slice(0, a.count)
          .map((p) => b.blockAt(p)).filter((x): x is NonNullable<typeof x> => !!x);
        if (!targets.length) throw new Error(`no ${a.block} within 32 blocks`);
        const before = this.count(a.block);
        await b.collectBlock.collect(targets, { ignoreNoPath: true });
        const got = this.count(a.block) - before;
        return { ok: got > 0, message: `you collected ${got} ${a.block}` };
      }
      case "give": {
        const item = this.mc.itemsByName[a.item];
        if (!item) throw new Error(`there is no item called ${a.item}`);
        const have = this.count(a.item);
        if (have < a.count) throw new Error(`you have only ${have} ${a.item}`);
        const p = this.player(a.player).position;
        await b.pathfinder.goto(new goals.GoalNear(p.x, p.y, p.z, 2));
        await b.lookAt(this.player(a.player).position.offset(0, 1.6, 0));
        await b.toss(item.id, null, a.count);
        return { ok: true, message: `you threw ${a.count} ${a.item} to ${a.player}` };
      }
      case "whisper":
        if (!b.players[a.player]) throw new Error(`${a.player} is not in this world`);
        b.whisper(a.player, a.text);
        return { ok: true, message: `you whispered to ${a.player}: "${a.text}"` };
      case "place": {
        const item = this.mc.itemsByName[a.block];
        if (!item || this.count(a.block) < 1) throw new Error(`you have no ${a.block}`);
        const ref = this.placeSpot();
        if (!ref) throw new Error("there is no free spot next to you to place it");
        await b.equip(item.id, "hand");
        await b.placeBlock(ref, new Vec3(0, 1, 0));
        const p = ref.position.offset(0, 1, 0);
        return { ok: true, message: `you placed ${a.block} at ${p.x} ${p.y} ${p.z}` };
      }
      case "eat": {
        const item = this.mc.itemsByName[a.item];
        if (!item || this.count(a.item) < 1) throw new Error(`you have no ${a.item}`);
        if (b.food >= 20) throw new Error("you are not hungry");
        await b.equip(item.id, "hand");
        await b.consume();
        return { ok: true, message: `you ate ${a.item}; food is now ${b.food}/20` };
      }
      case "store":
      case "take":
      case "look_in_chest": {
        const chestType = this.mc.blocksByName.chest;
        const chest = b.findBlock({ matching: chestType.id, maxDistance: 16 });
        if (!chest) throw new Error("there is no chest within 16 blocks");
        await b.pathfinder.goto(new goals.GoalNear(chest.position.x, chest.position.y, chest.position.z, 2));
        const box = await b.openContainer(chest);
        await new Promise((r) => setTimeout(r, 400)); // the chest's contents arrive just after it opens
        try {
          if (a.action !== "look_in_chest") {
            const item = this.mc.itemsByName[a.item];
            if (!item) throw new Error(`there is no item called ${a.item}`);
            if (a.action === "store") await box.deposit(item.id, null, a.count);
            else await box.withdraw(item.id, null, a.count);
          }
          const inside: Record<string, number> = {};
          for (const it of box.containerItems()) inside[it.name] = (inside[it.name] ?? 0) + it.count;
          const contents = Object.entries(inside).map(([k, v]) => `${k} x${v}`).join(", ") || "nothing";
          const did = a.action === "store" ? `you stored ${a.count} ${a.item}; ` : a.action === "take" ? `you took ${a.count} ${a.item}; ` : "";
          return { ok: true, message: `${did}the chest holds ${contents}` };
        } finally { box.close(); }
      }
      case "craft": {
        const item = this.mc.itemsByName[a.item];
        if (!item) throw new Error(`there is no item called ${a.item}`);
        const table = b.findBlock({ matching: this.mc.blocksByName.crafting_table.id, maxDistance: 4 });
        const recipe = b.recipesFor(item.id, null, 1, table ?? null)[0];
        if (!recipe) throw new Error(`you cannot craft ${a.item} with what you have${table ? "" : " (no crafting_table near)"}`);
        const times = Math.ceil(a.count / recipe.result.count);
        const before = this.count(a.item);
        await b.craft(recipe, times, table ?? undefined);
        return { ok: true, message: `you crafted ${this.count(a.item) - before} ${a.item}` };
      }
    }
  }

  /** A solid block next to the agent with air above it, to place a block on. */
  private placeSpot() {
    const b = this.bot;
    const feet = b.entity.position.floored();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const below = b.blockAt(feet.offset(dx, -1, dz));
      const at = b.blockAt(feet.offset(dx, 0, dz));
      if (below && below.boundingBox === "block" && at && at.name === "air") return below;
    }
    return undefined;
  }

  quit(): void { this.bot.quit(); }
}

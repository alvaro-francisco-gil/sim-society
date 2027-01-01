/**
 * People in a run (the scenario's `humans`): a person joins the localhost server with a real
 * Minecraft client and lives among the agents. Agents perceive them as any player (they hear their
 * chat, see them, see what they pick up). The engine logs the person like an agent, every event
 * marked `human: true`, so the frozen judge grades them with the per-agent sections it already has:
 *
 * - an observation every few seconds (position, who is near, where they look), read from the
 *   agents' clients: a person no agent can see is not observed that moment;
 * - what they say in public chat, and whisper to an agent (`/msg Ana ...`), as say and whisper
 *   actions, each followed by its result;
 * - what they pick up, as a `pick_up` action;
 * - health, food and inventory read by server command every ten seconds, and the final inventory
 *   for the summary.
 *
 * Not logged: what a person whispers to another person, gives by dropping items, or thinks.
 * With `rules` (src/sim/people.ts), what they say and type is also held to the run's bank and rules.
 */
import type { Bot } from "mineflayer";
import type { Observation } from "../agent/observation.js";
import { RunLog } from "./log.js";
import type { PeopleRules } from "./people.js";
import type { ActionResult, AgentSummary } from "./run.js";

const SPECTATOR = 3;

/**
 * A person's item counts, read slot by slot: `data get entity <name> Inventory` as a whole is cut short ("...")
 * once an item carries long components (the student kit's book and compass), and the items after it were lost.
 */
export function readInventory(rcon: (command: string) => string, name: string): Record<string, number> {
  const inv: Record<string, number> = {};
  for (let i = 0; i < 64; i++) {
    const id = /entity data: "(?:minecraft:)?([a-z0-9_]+)"/.exec(rcon(`data get entity ${name} Inventory[${i}].id`))?.[1];
    if (!id) break;
    inv[id] = (inv[id] ?? 0) + (parseNumber(rcon(`data get entity ${name} Inventory[${i}].count`)) ?? 1);
  }
  return inv;
}

/** A number from `data get entity <name> <path>`: "Alex has the following entity data: 20.0f". */
export function parseNumber(out: string): number | undefined {
  const m = /entity data: (-?[\d.]+)[a-z]?\s*$/i.exec(out.trim());
  return m ? Number(m[1]) : undefined;
}

export interface HumanRecorderOptions {
  humans: string[];
  /** The agents' clients: whoever sees the person reports where they are. */
  bots: Bot[];
  log: RunLog;
  t0: number;
  rcon: (cmd: string) => string;
  /** Under hearing by distance, who a public message reached. */
  sayRadius?: number;
  observeMs?: number;
  statusMs?: number;
  /** What a person said, aloud or to one alone, and who heard it, nearest first (the open world's talk). */
  onSaid?: (from: string, text: string, heard: string[]) => void;
  /** The run's bank and rules for people: speech checked, "!" commands handled. */
  rules?: PeopleRules;
}

export class HumanRecorder {
  private sums = new Map<string, AgentSummary>();
  private status = new Map<string, { health: number; food: number; inventory: Record<string, number> }>();
  private timers: NodeJS.Timeout[] = [];
  private seenDrops = new Set<number>();
  private off: (() => void)[] = [];
  /** The agents' clients still in the world: one who dies in the open world leaves it. */
  private eyes: Bot[];
  private ended?: (AgentSummary & { human: true })[];

  constructor(private o: HumanRecorderOptions) {
    this.eyes = [...o.bots];
    for (const b of o.bots) b.once("end", () => { this.eyes = this.eyes.filter((e) => e !== b); });
    for (const h of o.humans) {
      this.sums.set(h, { name: h, steps: 0, actions: {}, failedActions: 0, noDecision: 0, llmErrors: 0, llmCalls: 0, llmMs: 0, inputTokens: 0, outputTokens: 0, finalInventory: {} });
      this.status.set(h, { health: 20, food: 20, inventory: {} });
    }
  }

  private now = () => Date.now() - this.o.t0;
  private isHuman = (n: string | undefined): n is string => !!n && this.sums.has(n);

  /** A person's action, logged as an agent's: the action, then its result. */
  record(name: string, action: Record<string, unknown>, result: ActionResult): void {
    const sum = this.sums.get(name)!;
    const kind = String(action.action);
    sum.actions[kind] = (sum.actions[kind] ?? 0) + 1;
    if (!result.ok) sum.failedActions++;
    this.o.log.event({ type: "action", agent: name, human: true, step: sum.steps, action });
    this.o.log.event({ type: "result", agent: name, human: true, step: sum.steps, ...result });
  }

  /** Where a person is, from the first agent's client that sees them. */
  private sighting(name: string): { x: number; y: number; z: number; yaw: number; pitch: number } | undefined {
    for (const b of this.eyes) {
      const p = b.players[name];
      if (p?.entity && p.gamemode !== SPECTATOR) return { ...p.entity.position, yaw: p.entity.yaw, pitch: p.entity.pitch };
    }
    return undefined;
  }

  private distances(from: { x: number; y: number; z: number }, me: string): { name: string; distance: number }[] {
    const out: { name: string; distance: number }[] = [];
    const d = (p: { x: number; y: number; z: number }) => Math.hypot(p.x - from.x, p.y - from.y, p.z - from.z);
    for (const b of this.eyes) if (b.entity) out.push({ name: b.username, distance: d(b.entity.position) });
    for (const h of this.o.humans) if (h !== me) { const s = this.sighting(h); if (s) out.push({ name: h, distance: d(s) }); }
    return out.sort((a, b) => a.distance - b.distance);
  }

  /** The people online now. */
  online(): string[] {
    return this.o.humans.filter((h) => !!this.eyes[0]?.players[h]);
  }

  /** Waits until every person has joined (or, with `any`, one of them), up to `seconds`; returns who is still missing. */
  async waitForAll(seconds: number, tell: (missing: string[]) => void, any = false): Promise<string[]> {
    const until = Date.now() + seconds * 1000;
    let told = 0;
    for (;;) {
      const missing = this.o.humans.filter((h) => !this.online().includes(h));
      if (!missing.length || (any && missing.length < this.o.humans.length) || Date.now() >= until) return missing;
      if (Date.now() - told > 15_000) { tell(missing); told = Date.now(); }
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  start(): void {
    const { bots, log } = this.o;
    for (const h of this.online()) log.event({ type: "join", agent: h, human: true });
    const rules = this.o.rules;
    const onChat = (from: string, text: string) => {
      if (!this.isHuman(from)) return;
      if (rules && text.startsWith("!")) return rules.command(from, text);
      const result = rules?.spoke(from, { action: "say", text }) ?? { ok: true, message: `said "${text}"` };
      const pos = this.sighting(from);
      const r = this.o.sayRadius;
      const heard = result.ok && r !== undefined && pos ? this.distances(pos, from).filter((p) => p.distance <= r).map((p) => p.name) : undefined;
      this.record(from, { action: "say", text }, heard ? { ...result, heard } : result);
      if (result.ok) this.o.onSaid?.(from, text, heard ?? []);
    };
    for (const b of bots) {
      const onPublic = (from: string, text: string) => { if (b === this.eyes[0]) onChat(from, text); };
      b.on("chat", onPublic);
      this.off.push(() => b.off("chat", onPublic));
      const onWhisper = (from: string, text: string) => {
        if (!this.isHuman(from)) return;
        const action = { action: "whisper" as const, player: b.username, text };
        const result = rules?.spoke(from, action) ?? { ok: true, message: `whispered to ${b.username}: "${text}"` };
        this.record(from, action, result);
        if (result.ok) this.o.onSaid?.(from, text, [b.username]);
      };
      const onCollect = (collector: { username?: string; id: number }, collected: { id: number }) => {
        if (!this.isHuman(collector.username) || this.seenDrops.has(collected.id)) return;
        this.seenDrops.add(collected.id);
        const item = (collected as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
        if (item) this.record(collector.username, { action: "pick_up", item: item.name, count: item.count }, { ok: true, message: `picked up ${item.count} ${item.name}` });
      };
      b.on("whisper", onWhisper);
      b.on("playerCollect", onCollect as never);
      this.off.push(() => { b.off("whisper", onWhisper); b.off("playerCollect", onCollect as never); });
    }
    this.readStatus();
    this.timers.push(setInterval(() => this.observe(), this.o.observeMs ?? 2000));
    this.timers.push(setInterval(() => this.readStatus(), this.o.statusMs ?? 10_000));
  }

  private readStatus(): void {
    for (const h of this.o.humans) {
      try {
        const s = this.status.get(h)!;
        s.inventory = readInventory(this.o.rcon, h);
        s.health = parseNumber(this.o.rcon(`data get entity ${h} Health`)) ?? s.health;
        s.food = parseNumber(this.o.rcon(`data get entity ${h} foodLevel`)) ?? s.food;
      } catch { /* offline for a moment: keep the last reading */ }
    }
  }

  private observe(): void {
    for (const h of this.o.humans) {
      const pos = this.sighting(h);
      if (!pos) continue; // no agent can see the person now
      const sum = this.sums.get(h)!, s = this.status.get(h)!;
      sum.steps++;
      const observation: Observation = {
        t: this.now(), position: { x: pos.x, y: pos.y, z: pos.z }, health: s.health, food: s.food,
        timeOfDay: this.eyes[0]?.time?.timeOfDay ?? 0, inventory: s.inventory, nearbyBlocks: {},
        nearbyPlayers: this.distances(pos, h), chat: [], look: { yaw: pos.yaw, pitch: pos.pitch },
      };
      this.o.log.event({ type: "observation", agent: h, human: true, step: sum.steps, observation });
    }
  }

  /** Stops recording; returns each person's summary, with the final inventory read by command. */
  end(): (AgentSummary & { human: true })[] {
    if (this.ended) return this.ended;
    for (const t of this.timers) clearInterval(t);
    for (const f of this.off) f();
    this.o.rules?.end();
    this.readStatus();
    return this.ended = this.o.humans.map((h) => {
      const sum = this.sums.get(h)!;
      sum.finalInventory = this.status.get(h)!.inventory;
      this.o.log.event({ type: "agent_end", agent: h, human: true, steps: sum.steps });
      return { ...sum, human: true as const };
    });
  }
}

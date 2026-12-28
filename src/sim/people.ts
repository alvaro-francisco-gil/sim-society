/**
 * The people in a run under the same bank and rules as the agents (docs/playing-the-features.md).
 * A person plays with an ordinary Minecraft client; what they do there becomes the Action an agent
 * would send, and goes through the same Bank and InstitutionRules:
 *
 * - chat commands: `!pay Ana 3`, `!buy hint` (the pay and buy actions), `!money`, `!shop`, `!role`,
 *   `!help`. Agents never hear a line starting with "!";
 * - speech: a public message or a whisper the rules refuse is not passed to any agent, and the person
 *   is told what an agent would be told;
 * - zones: a person walking into a closed zone is moved back to where they stood outside it;
 * - a period whose actions for the person's role include no mining or placing puts them in
 *   adventure mode;
 * - their own balance, role and period on the action bar; earnings and payments told in chat (with the kit,
 *   short replies and news go to the action bar, and chat stays for people talking);
 * - zones marked by a fence of posts on their edge with coloured wool corners, since a person cannot
 *   see a zone otherwise; `!help` names each zone, its colour and the periods it is open in;
 * - on a server with our plugin, the student kit (src/sim/kit.ts): a book of menus whose clicks arrive here
 *   as the `!` lines they stand for, a compass to the period's room with a trail on the floor while it is held,
 *   signs at the turns of the daily walks, a sidebar, a schedule panel, the passing bell and room labels;
 * - a team project (src/sim/project.ts): their team on the sidebar, its page in the book (`!project`), and
 *   `!restart` to start their team's quest over (the book's My project), a blackboard over their team room's crafting table,
 *   the recipes their team knows unlocked in their own recipe book, and
 *   `!give Ana` to hand their pieces to a teammate within reach; holding the finished item near the teacher
 *   finishes the team, as it does for an agent;
 * - hunger (src/sim/hunger.ts): their food bar over the hotbar, kept by the plugin; walking into the canteen at
 *   lunch hands them the meal (nothing to type; `!eat` and "Take a meal" are fallbacks), eaten as Minecraft eats.
 *
 * It reads the world as it happens (chat, positions), so later sources of a person's actions (a
 * long-lived host, a web page, voice) feed the same actions in.
 */
import { Action, type ActionName } from "../agent/actions.js";
import type { Bank } from "./economy.js";
import type { InstitutionRules, Period } from "./institution.js";
import type { Zone } from "../world/beacons.js";
import { type Box, roomNameAt, zoneFence } from "../world/buildings.js";
import type { RunEvent, RunLog } from "./log.js";
import { type KitPlaces, bellCommand, boardCommand, kitAnswers, parseEaten, parseHolding, parsePoll, periodCommand, periodTitle, roomTitle, setupCommands, stateCommand, titleCommand, trailCommand, unpackedCommand, whereWords } from "./kit.js";
import { listed } from "./presentation.js";
import type { ProjectRules } from "./project.js";
import type { HungerRules } from "./hunger.js";
import type { ExamRules } from "./exam.js";
import { readInventory } from "./humans.js";
import { ZoneGuard } from "./zone-guard.js";
import type { ActionResult, PeopleSide } from "./run.js";

/** What a person typed after "!". */
export type Command =
  | { kind: "trade"; action: Extract<Action, { action: "pay" | "buy" }> }
  | { kind: "money" } | { kind: "shop" } | { kind: "help" }
  | { kind: "role"; choice?: string }
  | { kind: "goto"; room?: string }
  | { kind: "give"; to: string; item?: string; count?: number }
  | { kind: "project" }
  | { kind: "say"; text: string }
  | { kind: "team"; text: string }
  | { kind: "eat" }
  | { kind: "study" }
  | { kind: "restart" }
  | { kind: "usage"; message: string };

const USAGE = { pay: "!pay <name> <amount>, e.g. !pay Ana 3", buy: "!buy <item>, e.g. !buy hint" };

/** A chat line as a command, or undefined when it is not one (no leading "!"). */
export function parseCommand(text: string): Command | undefined {
  if (!text.startsWith("!")) return undefined;
  const [word = "", ...args] = text.slice(1).trim().split(/\s+/);
  switch (word.toLowerCase()) {
    case "pay": {
      const a = Action.safeParse({ action: "pay", player: args[0], amount: Number(args[1]) });
      return a.success && a.data.action === "pay" && args.length === 2 ? { kind: "trade", action: a.data } : { kind: "usage", message: USAGE.pay };
    }
    case "buy": {
      const a = Action.safeParse({ action: "buy", item: args[0]?.toLowerCase() });
      return a.success && a.data.action === "buy" && args.length === 1 ? { kind: "trade", action: a.data } : { kind: "usage", message: USAGE.buy };
    }
    case "money": case "balance": return { kind: "money" };
    case "shop": return { kind: "shop" };
    case "role": return { kind: "role", choice: args[0]?.toLowerCase() };
    case "give": {
      const n = args[2] === undefined ? undefined : Number(args[2]);
      return args.length >= 1 && args.length <= 3 && (n === undefined || (Number.isInteger(n) && n > 0))
        ? { kind: "give", to: args[0], ...(args[1] ? { item: args[1].toLowerCase() } : {}), ...(n ? { count: n } : {}) }
        : { kind: "usage", message: "!give <name> [item] [count], e.g. !give Ana (your project pieces) or !give Ana cobblestone 3" };
    }
    case "project": return { kind: "project" };
    case "eat": return { kind: "eat" };
    case "study": case "read": return { kind: "study" };
    case "restart": return { kind: "restart" };
    case "say": {
      const said = text.trim().slice(4).trim();
      return said ? { kind: "say", text: said } : { kind: "usage", message: "!say <text>, or just type it" };
    }
    case "team": {
      const said = text.trim().slice(5).trim();
      return said ? { kind: "team", text: said } : { kind: "usage", message: "!team <text>, or the book's Talk to… > My team" };
    }
    case "goto": return args.length === 1 ? { kind: "goto", room: args[0].toLowerCase() } : args.length === 0 ? { kind: "goto" } : { kind: "usage", message: "!goto <room>, e.g. !goto library; !goto alone points back to your period" };
    default: return { kind: "help" };
  }
}

/** A position from `data get entity <name> Pos`: "... entity data: [1.5d, 64.0d, -2.3d]". */
export function parsePos(out: string): { x: number; y: number; z: number } | undefined {
  const m = /\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/.exec(out);
  return m ? { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) } : undefined;
}

/** The longest reply shown on the action bar; longer ones go to chat. */
const NOTIFY_CHARS = 70;
/** How often a person in the meal's room at the meal is looked for, to hand them the meal. */
const MEAL_MS = 1000;

/** Corner colours of the zones, in the order of the scenario. */
const ZONE_COLOURS = ["red", "lime", "light_blue", "yellow", "magenta", "orange"];

/** The actions that break or place blocks: without any of them, a person plays in adventure mode. */
const BUILDING: readonly ActionName[] = ["collect", "place", "place_at", "place_pattern"];

/** What the server answers to a command for a player who is not there. */
const OFFLINE = /^No (player|entity) was found/;

/** The commands that do nothing but answer, open during an exam; a public line the kit held back is answered too. */
const IN_EXAM: readonly Command["kind"][] = ["help", "money", "role", "say", "usage"];

type Pos = { x: number; y: number; z: number };
type Part = { text: string; color?: string; clickEvent?: unknown; hoverEvent?: unknown };

/** A clickable piece of chat that types a command for the person; they press Enter to send it. */
const button = (label: string, command: string): Part => ({
  text: ` [${label}]`, color: "aqua",
  clickEvent: { action: "suggest_command", value: command },
  hoverEvent: { action: "show_text", contents: `Click to type ${command.trim()}, then press Enter` },
});

export interface PeopleRulesOptions {
  names: string[];
  log: RunLog;
  rcon: (cmd: string) => string;
  /** Where every agent stands now (pay within a radius). */
  agentsAt: () => ({ name: string } & Pos)[];
  /** Logs a person's action and its result, as an agent's (HumanRecorder.record). */
  record: (name: string, action: Record<string, unknown>, result: ActionResult) => void;
  /** How long people have to choose a role, when the institution asks. */
  chooseSeconds?: number;
  zoneMs?: number;
  barMs?: number;
  /** How often the kit's clicks are collected. */
  pollMs?: number;
  /** The scenario's travel: with "teleport", "Where is…" and `!goto` move a person into the room at once. */
  travel?: "walk" | "teleport";
  /** The way between two spots as a body walks it (the trail under a held compass); absent, no trail. */
  pathFor?: (from: Pos, to: Pos) => Promise<Pos[] | undefined>;
  /** The presentation day's stops, for the schedule panel. */
  tour?: string[];
  /** The open world has no rules, kit or modes of ours: people play plain Minecraft, and are welcomed as they arrive (src/sim/wild.ts). */
  open?: boolean;
}

export class PeopleRules implements PeopleSide {
  readonly names: string[];
  private bank?: Bank;
  private inst?: InstitutionRules;
  private project?: ProjectRules;
  private hunger?: HungerRules;
  private timers: NodeJS.Timeout[] = [];
  private choosing?: { options: string[]; answers: Record<string, string> };
  private exam?: ExamRules;
  /** The exam held now, if any: nobody in the run is heard, and the people tested are at their pads (src/sim/exam.ts). */
  private testing?: string;
  /** The last word each person had of the exam to come, told again only when it changes. */
  private examTold = new Map<string, string>();
  /** Who has been told of the exam on now: one who joins during it is told then. */
  private toldOn = new Set<string>();
  /** Where each person may stand while zones close (src/sim/zone-guard.ts). */
  private guard = new ZoneGuard(() => this.inst?.closedZones() ?? []);
  private mode = new Map<string, string>();
  /** The commands that put back what the zone fences changed. */
  private unmark: string[] = [];
  /** The zones fenced, each with its corners' colour. */
  private marked: { zone: string; colour: string }[] = [];
  /** The run's named rooms and homes, for the kit. */
  private places?: KitPlaces;
  /** The plugin answered: people have the kit. */
  private kit = false;
  /** Between a night's move home and the next period. */
  private night = false;
  /** The presentation day's stop now. */
  private touring?: string;
  /** The day now, for the schedule panel: 0 is the presentation day. */
  private day?: number;
  /** Each person's last trail: what it leads to, its cells, and whether one is being found. */
  private trails = new Map<string, { to: string; path: Pos[] }>();
  private finding = new Set<string>();
  /** Recipe-book ids unlocked for each person, and the blackboard last sent to each team room. */
  private unlocked = new Map<string, Set<string>>();
  private boardShown = new Map<string, string>();
  /** A room a person picked under "Where is…" (or `!goto`): their compass points there until the next period. */
  private picked = new Map<string, string>();

  constructor(private o: PeopleRulesOptions) { this.names = o.names; }

  private isPerson = (n: string) => this.names.includes(n);

  attach(bank: Bank | undefined, inst: InstitutionRules | undefined, project?: ProjectRules, hunger?: HungerRules, exam?: ExamRules): void {
    this.exam = exam;
    this.bank = bank;
    this.inst = inst;
    this.project = project;
    this.hunger = hunger;
    if (hunger) this.timers.push(setInterval(() => { for (const p of this.names) if (hunger.canTake(p, this.roomOf(this.position(p)))) void this.meal(p); }, MEAL_MS));
    this.o.log.listen((ev) => this.onEvent(ev));
  }

  async choose(question: string, options: string[], who: string[]): Promise<Record<string, string>> {
    const answers: Record<string, string> = {};
    this.choosing = { options, answers };
    const seconds = this.o.chooseSeconds ?? 60;
    for (const p of who) this.tell(p, `${question} You have ${seconds} seconds:`, options.map((r) => button(r, `!role ${r}`)));
    const until = Date.now() + seconds * 1000;
    while (Date.now() < until && who.some((p) => !answers[p])) await new Promise((r) => setTimeout(r, 250));
    this.choosing = undefined;
    return answers;
  }

  /**
   * Fences every zone's edge (zoneFence), corners in one wool colour per zone. build raises the boxes
   * and returns the commands that undo them, run at end(); a zone it cannot build is left unmarked.
   */
  async markZones(zones: Zone[], build: (boxes: Box[]) => Promise<string[]> | string[], groundY: (x: number, z: number) => number): Promise<void> {
    for (const [i, z] of zones.entries()) {
      const colour = ZONE_COLOURS[i % ZONE_COLOURS.length];
      try {
        this.unmark.unshift(...await build(zoneFence(z, `${colour}_wool`, groundY)));
        this.marked.push({ zone: z.name, colour: colour.replace("_", " ") });
      } catch (e) {
        this.o.log.event({ type: "setup", command: `fence zone ${z.name}`, output: `not marked: ${(e as Error).message}` });
      }
    }
  }

  /** The fenced zones, their colours and, when the timetable closes zones, the periods each is open in. */
  private legend(): string {
    const tt = this.inst?.inst.timetable ?? [];
    const closes = tt.some((p) => p.open);
    return this.marked.map(({ zone, colour }) => {
      if (!closes) return `${zone} (${colour} corners)`;
      const open = [...new Set(tt.filter((p) => !p.open || p.open.includes(zone)).map((p) => p.name))];
      const when = open.length === new Set(tt.map((p) => p.name)).size ? "always open" : open.length ? `open in ${listed(open)}` : "never open";
      return `${zone} (${colour} corners, ${when})`;
    }).join(", ");
  }

  /** The named rooms and homes of the run, before ready(): the kit's compass, labels and "Where is…". */
  setPlaces(p: KitPlaces): void { this.places = p; }

  /** The commands that put back what the zone fences changed, last fence first. */
  get unmarkCommands(): readonly string[] { return this.unmark; }

  ready(): void {
    if (this.o.open) return;
    this.startKit();
    for (const p of this.names) {
      this.tell(p, this.kit
        ? "You play by the same rules as the agents. Your day is on the top left, you on the top right; the book (slot 1) pays, shops, talks to one person, and has the rules under Help."
        : "You play by the same rules as the agents. Type !help for what you can do.", [button("help", "!help")]);
      if (this.marked.length) this.tellUnlessShown(p, `Places: ${this.legend()}.`);
      if (this.inst) this.tellUnlessShown(p, this.inst.briefFor(p));
      this.applyMode(p);
    }
    if (this.bank || this.inst || this.kit) this.timers.push(setInterval(() => this.bar(), this.o.barMs ?? 2000));
    if (this.inst?.inst.timetable.some((p) => p.open)) this.timers.push(setInterval(() => this.watchZones(), this.o.zoneMs ?? 1000));
  }

  /**
   * Hands people the kit when the server has our plugin, and collects their clicks as the `!` lines they stand
   * for. Without the plugin (`simkit` unknown), people play by typing, as before, and the log says so.
   */
  private startKit(): void {
    let status: string;
    try { status = this.o.rcon("simkit status"); } catch (e) { status = (e as Error).message; }
    if (!kitAnswers(status)) {
      this.o.log.event({ type: "setup", command: "simkit status", output: `no student kit, people type commands: ${status}` });
      return;
    }
    const e = this.bank?.e;
    const cmds = setupCommands({
      people: this.names, currency: e?.currency, radius: e?.pay?.radius, shop: e?.shop,
      timetable: this.inst?.inst.timetable, places: this.places, travel: this.o.travel, tour: this.o.tour,
      ...(this.project ? { projectPeriod: this.project.p.period } : {}),
      ...(this.inst ? { lead: { role: this.inst.inst.lead, names: [...this.inst.roles].filter(([, r]) => r === this.inst!.inst.lead).map(([n]) => n) } } : {}),
    });
    for (const c of cmds) {
      const out = this.o.rcon(c);
      if (out !== "ok") throw new Error(`the student kit refused ${c.split(" ").slice(0, 2).join(" ")}: ${out}`);
    }
    this.o.log.event({ type: "setup", command: "student kit", output: `${cmds.length} commands: ${this.o.rcon("simkit status")}` });
    this.kit = true;
    // Each run's recipe book starts empty: a person sees unlocked only what their team knows (unlockRecipes).
    if (this.project) for (const p of this.names) try { this.o.rcon(`recipe take ${p} *`); } catch { /* offline */ }
    this.timers.push(setInterval(() => this.collectClicks(), this.o.pollMs ?? 250));
  }

  /** Clicks in the kit, handled as the lines they stand for. */
  private collectClicks(): void {
    let out: string;
    try { out = this.o.rcon("simkit poll"); } catch { return; }
    for (const { name, line } of parsePoll(out)) if (this.isPerson(name)) this.command(name, line);
    for (const { name, item, level } of parseEaten(out)) if (this.isPerson(name) && this.hunger) {
      this.hunger.ate(name, item, level);
      this.o.record(name, { action: "eat", item }, { ok: true, message: `you ate ${item}; food is now ${level}/20` });
    }
  }

  /** Where a person's compass points: home at night, the tour's stop, the next period's room once the bell rang, the
   *  period's (their team's room for the project), else home. */
  private target(p: string): string | undefined {
    const home = this.places?.homes[p];
    const team = this.project?.teamOf(p)?.room;
    const room = (q: Period | undefined) => (team && this.project!.isPeriod(q?.name) ? team : q?.room);
    return this.night ? home : this.picked.get(p) ?? this.touring ?? room(this.inst?.next) ?? room(this.inst?.period) ?? home;
  }

  /** For an agent's ears: does it hear this line from this player? to: the agent, for a whisper. */
  hears = (from: string, text: string, to?: string): boolean => {
    if (!this.isPerson(from)) return true;
    if (text.startsWith("!") || this.testing) return false;
    return !this.inst?.check(from, to ? { action: "whisper", player: to, text } : { action: "say", text }, () => undefined);
  };

  /** A person spoke (say or whisper): the result an agent would get, refusals logged and told. */
  spoke(name: string, action: Extract<Action, { action: "say" | "whisper" }>): ActionResult {
    if (this.testing) {
      const message = "an exam is on, and nobody may talk";
      this.tell(name, `Not heard: ${message}.`, [], "red");
      return { ok: false, message };
    }
    const r = this.inst?.check(name, action, () => undefined);
    if (r) {
      this.inst!.refused(name, action, r, { human: true });
      this.tell(name, `Not heard: ${r.message}.`, [], "red");
      return { ok: false, message: r.message };
    }
    return action.action === "say" ? { ok: true, message: `said "${action.text}"` } : { ok: true, message: `whispered to ${action.player}: "${action.text}"` };
  }

  /** A "!" line from a person: typed in chat, or clicked in the kit. */
  command(name: string, text: string): void {
    const c = parseCommand(text);
    if (!c) return;
    if (c.kind === "usage") return this.tell(name, `Type ${c.message}.`);
    if (this.testing && !IN_EXAM.includes(c.kind)) return this.notify(name, "Not now: an exam is on.");
    if (c.kind === "help") return this.help(name);
    if (c.kind === "money") return this.notify(name, this.bank ? `You have ${this.bank.balance(name)} ${this.bank.e.currency}.` : "There is no money in this run.");
    if (c.kind === "goto") return this.goTo(name, c.room);
    if (c.kind === "give") return this.give(name, c.to, c.item, c.count);
    if (c.kind === "eat") return void this.meal(name, true);
    if (c.kind === "study") return this.study(name);
    if (c.kind === "restart") return this.restart(name);
    if (c.kind === "project") {
      const page = this.project?.page(name, this.everyone()) ?? [];
      return this.tell(name, page.length ? `Your project: ${page.join(" · ")}` : "You are in no team project.");
    }
    if (c.kind === "shop") {
      const shop = this.bank?.e.shop ?? [];
      return this.tell(name, shop.length ? "The World sells (one click types the command):" : "Nothing is for sale here.",
        shop.map((s) => button(`${s.item}: ${s.price} ${this.bank!.e.currency}`, `!buy ${s.item}`)));
    }
    if (c.kind === "role") return this.role(name, c.choice);
    if (c.kind === "say") return this.heldBack(name, c.text);
    if (c.kind === "team") return this.toTeam(name, c.text);
    this.trade(name, c.action);
  }

  /**
   * A line to one's whole team (the kit's Talk to… > My team): a whisper to each teammate that is an agent, through the
   * server's /msg as one typed (src/sim/humans.ts logs each); one the rules refuse is logged as refused, and the person
   * told once who did not hear it. Teammates who are people read it on the kit, which sends it to them.
   */
  private toTeam(name: string, text: string): void {
    const t = this.project?.teamOf(name);
    if (!t) return this.notify(name, "You are in no team.");
    const unheard: string[] = [];
    let why = "";
    for (const m of t.members.filter((m) => m !== name && !this.isPerson(m))) {
      const action = { action: "whisper" as const, player: m, text };
      const r = this.inst?.check(name, action, () => undefined);
      if (r) {
        this.inst!.refused(name, action, r, { human: true });
        this.o.record(name, action, { ok: false, message: r.message });
        unheard.push(m);
        why = r.message;
      } else this.o.rcon(`execute as ${name} run msg ${m} ${text}`);
    }
    if (unheard.length) this.tell(name, `Not heard by: ${unheard.join(", ")} (${why}).`, [], "red");
  }

  /**
   * A public line the kit held back, as the rules would refuse it (a person's chat only shows what the agents heard):
   * refused and logged as a typed one. Allowed by now (the period changed as they spoke), it was still heard by no one.
   */
  private heldBack(name: string, text: string): void {
    const action = { action: "say" as const, text };
    const result = this.spoke(name, action);
    if (result.ok) this.tell(name, "Not heard: the rules changed as you spoke; say it again.", [], "red");
    this.o.record(name, action, result.ok ? { ok: false, message: "the rules changed as they spoke; nobody heard it" } : result);
  }

  private help(name: string): void {
    if (this.o.open) return this.tell(name, "Just play: talk in chat, and whoever is near hears you. /msg <name> <text> talks to one person.");
    const test = this.testing && this.exam?.personTest(name, this.testing);
    if (test) return this.tell(name, test);
    const parts = [button("my money", "!money"), button("shop", "!shop"), button("pay someone", "!pay "), button("my role", "!role")];
    this.tell(name, "Talk in chat as usual. To talk to one person only: right-click them with the book (Talk to), or the book's Talk to…; /all talks to everyone again. Commands:", parts);
    if (this.inst) this.tell(name, this.inst.briefFor(name));
    const exam = this.exam?.personBrief(name, this.inst?.period);
    if (exam) this.tell(name, exam);
    if (this.marked.length) this.tell(name, `Places: ${this.legend()}.`);
  }

  private role(name: string, choice?: string): void {
    if (this.choosing && choice) {
      if (!this.choosing.options.includes(choice)) return this.tell(name, `Choose one of: ${this.choosing.options.join(", ")}.`);
      this.choosing.answers[name] = choice;
      return this.notify(name, `You chose ${choice}.`);
    }
    this.tell(name, this.inst ? this.inst.briefFor(name) : "There are no roles in this run.");
  }

  /** pay and buy, through the run's bank as an agent's. */
  private trade(name: string, typed: Extract<Action, { action: "pay" | "buy" }>): void {
    // A name typed in any case means the player of that name.
    const action = typed.action === "pay"
      ? { ...typed, player: Object.keys(this.bank?.all() ?? {}).find((n) => n.toLowerCase() === typed.player.toLowerCase()) ?? typed.player }
      : typed;
    let result: ActionResult;
    const refusal = this.inst?.check(name, action, () => undefined);
    if (refusal) { this.inst!.refused(name, action, refusal, { human: true }); result = { ok: false, message: refusal.message }; }
    else if (!this.bank) result = { ok: false, message: "there is no money here" };
    else if (action.action === "pay") result = this.bank.pay(name, action.player, action.amount, this.nearby(name));
    else {
      const { text, ...r } = this.bank.buy(name, action.item);
      result = r.ok && text !== undefined ? { ...r, message: `${r.message}: ${text}` } : r;
    }
    this.o.record(name, action, result);
    const reply = `${result.ok ? "" : "No: "}${result.message[0].toUpperCase()}${result.message.slice(1)}.`;
    // What a purchase says is something to keep reading: chat.
    if (action.action === "buy" && result.ok) this.tell(name, reply); else this.notify(name, reply);
  }

  /**
   * `!goto <room>` ("Where is…", the compass's menu; `!goto` alone, "Back to my period", undoes a pick): with travel by teleport, into the room at once if it is open now, as
   * an agent's go_to_room; walking, the compass points there until the next period, and its trail shows the way.
   */
  private goTo(name: string, room?: string): void {
    if (room === undefined) {
      this.picked.delete(name);
      const t = this.target(name);
      this.notify(name, t ? `Your compass points to ${roomTitle(t)} again.` : "Your compass points nowhere now: go where you like.");
      if (this.kit) this.sidebar();
      return;
    }
    const r = this.places?.rooms.get(room);
    if (!r) return this.notify(name, `No: there is no room called ${room}.`);
    if (this.o.travel !== "teleport") {
      this.picked.set(name, room);
      const at = this.position(name);
      const n = at && Math.round(Math.hypot(r.entry.x + 0.5 - at.x, r.entry.z + 0.5 - at.z));
      const far = at ? `${n} block${n === 1 ? "" : "s"} away, ` : "";
      this.notify(name, `${roomTitle(room)}: ${far}${r.storey === null ? "below the ground" : `floor ${r.storey}`}. Hold your compass to see the way.`);
      if (this.kit) this.sidebar();
      return;
    }
    const action: Action = { action: "go_to_room", room };
    const refusal = this.inst?.check(name, action, () => undefined);
    let result: ActionResult;
    if (refusal) { this.inst!.refused(name, action, refusal, { human: true }); result = { ok: false, message: refusal.message }; }
    else {
      try { this.o.rcon(`tp ${name} ${r.entry.x + 0.5} ${r.entry.y} ${r.entry.z + 0.5}`); } catch { /* offline */ }
      this.guard.placed(name, { x: r.entry.x + 0.5, y: r.entry.y, z: r.entry.z + 0.5 });
      result = { ok: true, message: `you are in ${roomTitle(room)}: you were moved there at once` };
    }
    this.o.record(name, action, result);
    this.notify(name, `${result.ok ? "" : "No: "}${result.message[0].toUpperCase()}${result.message.slice(1)}.`);
  }

  /** The meal into a person's inventory: on walking into its room at the meal, or asked for (`!eat`, "Take a meal"). */
  private async meal(name: string, asked = false): Promise<void> {
    const r: ActionResult = this.hunger ? await this.hunger.take(name, this.roomOf(this.position(name))) : { ok: false, message: "nobody gets hungry in this run" };
    if (asked) this.o.record(name, { action: "eat", item: "meal" }, r);
    if (!r.ok) return asked ? this.notify(name, `No: ${r.message[0].toUpperCase()}${r.message.slice(1)}.`) : undefined;
    try {
      this.o.rcon(`title ${name} times 5 60 10`);
      this.o.rcon(`title ${name} subtitle ${JSON.stringify({ text: "Hold it and keep the right button down to eat", color: "yellow" })}`);
      this.o.rcon(`title ${name} title ${JSON.stringify({ text: "Lunch tray", color: "gold" })}`);
    } catch { /* offline */ }
    this.tell(name, `Lunch tray: ${r.message.replace(/^you were handed your meal in the [^:]+: /, "")}. Hold it and keep the right button down to eat.`);
    if (this.kit) this.sidebar();
  }

  /** `!study`, the book's "Study at the shelf", or a right-click on a lectern or bookshelf: the shelf's recipe books, as an agent's study. */
  private study(name: string): void {
    const r = this.project?.study(name, this.roomOf(this.position(name))) ?? { ok: false, message: "there are no recipe books here" };
    this.o.record(name, { action: "study" }, r);
    this.tell(name, `${r.ok ? "" : "No: "}${r.message[0].toUpperCase()}${r.message.slice(1)}${/[.!]$/.test(r.message) ? "" : "."}`);
  }

  /** `!restart`, or "Start this quest over" in My project: the team's quest dealt again, as an agent's restart_quest. */
  private restart(name: string): void {
    const r = this.project?.restart(name) ?? { ok: false, message: "there is no team project here" };
    this.o.record(name, { action: "restart_quest" }, r);
    this.tell(name, `${r.ok ? "" : "No: "}${r.message[0].toUpperCase()}${r.message.slice(1)}.`);
    if (r.ok && this.kit) this.sidebar();
  }

  private roomOf(at: Pos | undefined): string | undefined { return roomNameAt(this.places?.buildings ?? [], at); }

  /** Everyone in the run, people first, as the project deals them. */
  private everyone(): string[] { return [...this.names, ...this.o.agentsAt().map((a) => a.name)]; }

  /** What a person holds, by item. */
  private inventory(name: string): Record<string, number> {
    try { return readInventory(this.o.rcon, name); } catch { return {}; }
  }

  /**
   * `!give Ana` (the project page's teammates in the book): every piece of the project the person holds, to a teammate
   * within reach; `!give Ana cobblestone 3`, any item to anyone within reach. Logged as an agent's give.
   */
  private give(name: string, typed: string, item?: string, count?: number): void {
    const to = [...this.o.agentsAt().map((a) => a.name), ...this.names].find((n) => n.toLowerCase() === typed.toLowerCase()) ?? typed;
    const inv = this.inventory(name), reach = this.bank?.e.pay?.radius ?? 6;
    const team = this.project?.teamOf(name), project = team ? this.project!.questItems(team) : [];
    const items = item ? [[item, Math.min(count ?? inv[item] ?? 0, inv[item] ?? 0)] as const] : Object.entries(inv).filter(([i]) => project.includes(i));
    const tell = (r: ActionResult) => this.notify(name, `${r.ok ? "" : "No: "}${r.message[0].toUpperCase()}${r.message.slice(1)}.`);
    if (!items.length || items.every(([, n]) => n <= 0)) {
      const r = { ok: false, message: item ? `you have no ${item}` : "you hold no piece of the project" };
      this.o.record(name, { action: "give", player: to, item: item ?? "-", count: count ?? 0 }, r);
      return tell(r);
    }
    const near = this.nearby(name).find((p) => p.name === to);
    for (const [it, n] of items) {
      const action: Action = { action: "give", player: to, item: it, count: Math.max(1, n) };
      const refusal = this.inst?.check(name, action, (who) => this.o.agentsAt().find((a) => a.name === who) ?? this.position(who));
      let r: ActionResult;
      if (refusal) { this.inst!.refused(name, action, refusal, { human: true }); r = { ok: false, message: refusal.message }; }
      else if (!near) r = { ok: false, message: `${to} is not here` };
      else if (near.distance > reach) r = { ok: false, message: `${to} is ${Math.round(near.distance)} blocks away; walk within ${reach} blocks first` };
      else if (n < 1 || (count !== undefined && count > n)) r = { ok: false, message: `you have only ${inv[it] ?? 0} ${it}` };
      else {
        this.o.rcon(`clear ${name} ${it} ${n}`);
        this.o.rcon(`give ${to} ${it} ${n}`);
        r = { ok: true, message: `you gave ${to} ${n} ${it}` };
      }
      this.o.record(name, action, r);
      tell(r);
      if (!r.ok) return;
    }
  }

  /** A person holding the project's item near the teacher finishes their team, as an agent does (src/sim/project.ts). */
  private checkProject(p: string): void {
    if (this.testing || !this.project?.teamOf(p)) return; // their things are put away
    this.project.observed(p, this.inventory(p), this.nearby(p));
  }

  private position(name: string): Pos | undefined {
    try { return parsePos(this.o.rcon(`data get entity ${name} Pos`)); } catch { return undefined; }
  }

  private nearby(name: string): { name: string; distance: number }[] {
    const me = this.position(name);
    if (!me) return [];
    const others = [...this.o.agentsAt(), ...this.names.filter((n) => n !== name).flatMap((n) => { const p = this.position(n); return p ? [{ name: n, ...p }] : []; })];
    return others.map((p) => ({ name: p.name, distance: Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) })).sort((a, b) => a.distance - b.distance);
  }

  /**
   * Stepping into a closed zone from outside: moved back to the last spot allowed, told and logged. Whoever was in
   * a zone as it closed walks out freely and is told once where to go; whoever is pushed back again and again is
   * moved to the period's room instead, with a zone_pinned warning in the log (src/sim/zone-guard.ts).
   */
  private watchZones(): void {
    if (this.testing) return;
    const t = Date.now();
    for (const p of this.names) {
      const now = this.position(p);
      if (!now) continue;
      const g = this.guard.step(p, now, t);
      if (g.kind === "ok") {
        const room = this.target(p);
        for (const z of g.closedOn) this.notify(p, `${z.name[0].toUpperCase()}${z.name.slice(1)} is closed now${room ? `: head to ${roomTitle(room)}` : ""}.`);
        continue;
      }
      const r = this.inst!.closedRefusal(g.zone);
      const action: Action = { action: "go_to", x: Math.round(now.x), y: Math.round(now.y), z: Math.round(now.z) };
      this.inst!.refused(p, action, r, { human: true });
      this.o.record(p, action, { ok: false, message: r.message });
      if (g.kind === "back") {
        this.o.rcon(`tp ${p} ${g.to.x} ${g.to.y} ${g.to.z}`);
        this.notify(p, `${r.message[0].toUpperCase()}${r.message.slice(1)}: you were moved back.`);
        continue;
      }
      const room = this.target(p), entry = room ? this.inst!.roomEntry?.(room) : undefined;
      const to = entry && { x: entry.x + 0.5, y: entry.y, z: entry.z + 0.5 };
      this.o.log.event({ type: "institution", kind: "zone_pinned", agent: p, zone: g.zone.name, pushes: g.pushes, at: now, ...(to ? { to, room } : {}), period: this.inst!.period?.name });
      if (to) {
        this.o.rcon(`tp ${p} ${to.x} ${to.y} ${to.z}`);
        this.guard.placed(p, to);
        this.notify(p, `${g.zone.name[0].toUpperCase()}${g.zone.name.slice(1)} is closed now: you were moved to ${roomTitle(room!)}.`);
      } else {
        this.guard.placed(p, now);
        this.notify(p, `${g.zone.name[0].toUpperCase()}${g.zone.name.slice(1)} is closed now: walk out of it.`);
      }
    }
    this.guard.tick();
  }

  /** Survival, or adventure when the person's role may neither mine nor place now. */
  private applyMode(p: string): void {
    const allowed = this.inst?.actionsFor(p);
    const mode = (this.testing && this.exam?.personTest(p, this.testing)) || !allowed || allowed.some((a) => BUILDING.includes(a)) ? "survival" : "adventure";
    if (this.mode.get(p) === mode) return;
    // Offline, it reached nobody: set again with the next look at them (bar).
    try { if (!OFFLINE.test(this.o.rcon(`gamemode ${mode} ${p}`))) this.mode.set(p, mode); } catch { /* the server is busy for a moment */ }
  }

  private bar(): void {
    for (const p of this.names) { this.applyMode(p); this.tellOfExam(p); }
    if (this.kit) return this.sidebar();
    for (const p of this.names) {
      const parts = [
        ...(this.inst ? [this.inst.roleOf(p), ...(this.inst.period ? [this.inst.period.name] : [])] : []),
        ...(this.bank ? [`${this.bank.balance(p)} ${this.bank.e.currency}`] : []),
      ];
      try { this.o.rcon(`title ${p} actionbar ${JSON.stringify({ text: parts.join(" · "), color: "yellow" })}`); } catch { /* offline */ }
    }
  }

  /** Each person's sidebar and compass, as the run stands now; the trail for those holding the compass. */
  private sidebar(): void {
    let holding: string[] = [];
    if (this.o.pathFor) try { holding = parseHolding(this.o.rcon("simkit holding")); } catch { /* busy */ }
    for (const p of this.names) {
      this.checkProject(p);
      const at = this.position(p);
      const team = this.project?.teamOf(p);
      const cmd = stateCommand(p, {
        ...(team ? { team: `${team.name[0].toUpperCase()}${team.name.slice(1)}, ${roomTitle(team.room)}`, teamRoom: team.room, quest: this.project!.questWords(team), project: this.project!.page(p, this.everyone()), mates: team.members.filter((m) => m !== p) } : {}),
        ...(this.bank ? { coins: this.bank.balance(p) } : {}),
        ...(this.inst ? { role: this.inst.roleOf(p), say: !this.testing && !this.inst.check(p, { action: "say", text: "" }, () => undefined) } : {}),
        period: this.testing ? "exam" : this.night ? "night" : this.inst?.period?.name ?? "-",
        ...(at ? { room: whereWords(this.places?.buildings ?? [], at) } : {}),
        ...(!this.testing && this.target(p) ? { target: this.target(p) } : {}),
        ...(this.hunger?.canTake(p, this.roomOf(at)) ? { meal: true } : {}),
      });
      try { this.o.rcon(cmd); } catch { /* the server is busy for a moment */ }
      if (at && !this.testing && holding.includes(p)) this.trail(p, at);
      this.unlockRecipes(p);
    }
    this.boards();
  }

  /** Recipes a person's team knows, unlocked in their own Minecraft recipe book: a click lays them in the crafting grid. */
  private unlockRecipes(p: string): void {
    const had = this.unlocked.get(p) ?? this.unlocked.set(p, new Set()).get(p)!;
    for (const id of this.project?.recipesKnown(p) ?? []) {
      if (had.has(id)) continue;
      try { this.o.rcon(`recipe give ${p} minecraft:${id}`); had.add(id); } catch { /* busy: next time */ }
    }
  }

  /** Each team room's blackboard, sent again when it changes (src/sim/project.ts, board). */
  private boards(): void {
    for (const t of this.project?.teams ?? []) {
      const table = this.places?.tables?.get(t.room);
      if (!table) continue;
      const cmd = boardCommand(t.room, table, this.project!.board(t, this.everyone()));
      if (this.boardShown.get(t.room) === cmd) continue;
      try { if (this.o.rcon(cmd) === "ok") this.boardShown.set(t.room, cmd); } catch { /* busy */ }
    }
  }

  /**
   * The way from where a person stands to their compass's room, found as a body would walk it, and sent to the
   * plugin, which draws it on the floor while they hold the compass. Found again only when the target changes or
   * they leave it by more than 4 blocks: walking along it needs nothing new.
   */
  private trail(p: string, at: Pos): void {
    const to = this.target(p), room = to ? this.places?.rooms.get(to) : undefined;
    if (!to || !room || this.finding.has(p)) return;
    const had = this.trails.get(p);
    if (had && had.to === to && had.path.some((c) => Math.hypot(c.x + 0.5 - at.x, c.y - at.y, c.z + 0.5 - at.z) < 4)) return;
    this.finding.add(p);
    this.o.pathFor!(at, room.entry).then((path) => {
      this.trails.set(p, { to, path: path ?? [] });
      try { this.o.rcon(trailCommand(p, path ?? [])); } catch { /* busy */ }
    }).catch(() => {}).finally(() => this.finding.delete(p));
  }

  private onEvent(ev: RunEvent): void {
    if (ev.type === "phase" || ev.type === "tour" || (ev.type === "institution" && (ev.kind === "period" || ev.kind === "bell")) || ev.type === "home") this.picked.clear();
    if (ev.type === "phase" && typeof ev.name === "string") {
      const m = /-(\d+)$/.exec(ev.name);
      this.day = ev.name.startsWith("tour-") ? 0 : m ? Number(m[1]) : this.day;
      if (!ev.name.startsWith("tour-")) this.touring = undefined;
      return;
    }
    if (ev.type === "tour") {
      const room = String(ev.room);
      if (ev.kind === "stop") {
        this.touring = room;
        if (this.kit) try { this.o.rcon(periodCommand(`tour-${room}`, Number(ev.seconds), "Presentation day", `Follow the tour to ${roomTitle(room)} (${ev.stop} of ${ev.of})`, 0)); } catch { /* busy */ }
      } else if (this.kit) try { this.o.rcon(titleCommand(roomTitle(room), String(ev.where))); } catch { /* busy */ }
      for (const p of this.names) this.tellUnlessShown(p, String(ev.text ?? `Presentation day: follow the tour to ${roomTitle(room)}.`));
      if (this.kit) this.sidebar();
      return;
    }
    if (ev.type === "institution" && ev.kind === "bell") {
      const next = this.inst?.next;
      if (this.kit && next) try { this.o.rcon(bellCommand(next.name, Number(ev.seconds), next.room)); } catch { /* busy */ }
      if (this.kit) this.sidebar();
      return;
    }
    // Moved home by the run: where they now stand is theirs, even in a zone that closes (src/sim/days.ts).
    if (ev.type === "home" && this.isPerson(String(ev.agent))) {
      const at = ev.at as { x: number; y: number; z: number }, p = String(ev.agent);
      this.guard.placed(p, { x: at.x + 0.5, y: at.y, z: at.z + 0.5 });
      this.notify(p, `You are home, in ${ev.room}.`);
      if (this.kit && String(ev.when).startsWith("night") && !this.night) {
        this.night = true;
        try { this.o.rcon(periodCommand("night", 0, "Night", "Everyone sleeps in their dorm")); } catch { /* busy */ }
        this.sidebar();
      }
      return;
    }
    if (ev.type === "institution" && ev.kind === "period") {
      this.night = false;
      this.touring = undefined;
      for (const p of this.names) {
        this.tellUnlessShown(p, this.inst!.briefFor(p));
        this.applyMode(p);
        // On none of the kit's panels, so in chat; a rule to teach, or that one is tested, once until it changes.
        const line = this.exam?.personBrief(p, this.inst!.period);
        if (line && this.examTold.get(p) !== line && this.reached(p, line)) this.examTold.set(p, line);
      }
      const period = this.inst?.period;
      if (this.kit && period) {
        const { title, subtitle } = periodTitle(period);
        try { this.o.rcon(periodCommand(period.name, period.seconds, title, subtitle, this.day)); } catch { /* busy */ }
        this.sidebar();
      }
      return;
    }
    if (ev.type === "world" && (ev.exam === "begins" || ev.exam === "ends")) return this.examTurns(ev);
    if (ev.type === "world" && ev.project === "deal" && this.project) {
      for (const p of Object.keys(ev.holds as Record<string, unknown>)) if (this.isPerson(p)) {
        this.tellUnlessShown(p, `Project: ${this.project.page(p, this.everyone()).join(" · ")}. Give your pieces from the book (My project), or type !give <name>.`);
        if (this.kit) { this.notify(p, "Project: see My project in the book"); this.sidebar(); }
      }
      return;
    }
    if (ev.type === "world" && ev.hunger === "drain" && this.hunger) {
      for (const p of this.names) if (this.hunger.hungry(p)) this.notify(p, `You are hungry: you walk slowly. Eat at the ${this.hunger.room} at ${this.hunger.h.meal}.`);
      return;
    }
    if (ev.type === "world" && ev.project === "done") {
      for (const p of (ev.members as string[]) ?? []) if (this.isPerson(p)) this.tell(p, `Quest ${ev.quest} of ${ev.of} done: ${ev.agent} showed the ${String(ev.make).replace(/_/g, " ")} to ${ev.to}.${Number(ev.quest) < Number(ev.of) ? " Your next quest is in My project." : " Your team has done every quest!"}`);
      return;
    }
    if (ev.type !== "world" || !this.bank) return;
    const cur = this.bank.e.currency;
    if (ev.economy === "earn" && this.isPerson(String(ev.agent))) this.notify(String(ev.agent), `You earned ${ev.amount} ${cur} ${ev.why}.`);
    if (ev.economy === "pay" && this.isPerson(String(ev.to))) this.notify(String(ev.to), `${ev.agent} paid you ${ev.amount} ${cur}.`);
  }

  /** An exam begins (before anyone is moved to a pad) or has ended (everyone is back). */
  private examTurns(ev: RunEvent): void {
    this.testing = ev.exam === "begins" ? String(ev.which) : undefined;
    this.toldOn.clear();
    if (this.testing && this.kit) try { this.o.rcon(periodCommand("exam", Number(ev.seconds), "Exam", "Alone and in silence", this.day)); } catch { /* busy */ }
    for (const p of this.names) {
      this.applyMode(p);
      if (this.testing) this.tellOfExam(p);
      else { const at = this.position(p); if (at) this.guard.placed(p, at); }
    }
    if (this.kit) this.sidebar();
  }

  private tellOfExam(p: string): void {
    if (!this.testing || this.toldOn.has(p)) return;
    const line = this.exam?.personTest(p, this.testing) ?? "The students are being tested, each alone. Until they are back nobody is heard.";
    if (this.reached(p, line)) this.toldOn.add(p);
  }

  /** A short reply or piece of news for one person: on the action bar with the kit (chat stays for people talking), else in chat. */
  private notify(name: string, text: string): void {
    // Past a line's length (a purchase's text), chat: the action bar shows a few seconds of one line.
    if (!this.kit || text.length > NOTIFY_CHARS) return this.tell(name, text);
    try { this.o.rcon(`title ${name} actionbar ${JSON.stringify({ text, color: "yellow" })}`); } catch { /* offline */ }
  }

  /** A line from the World to one person only (agents never receive it); reached: false when they are offline. */
  private tell(name: string, text: string, parts: Part[] = [], color?: "red"): void { this.reached(name, text, parts, color); }
  private reached(name: string, text: string, parts: Part[] = [], color?: "red"): boolean {
    try { return !OFFLINE.test(this.o.rcon(`tellraw ${name} ${JSON.stringify(["", { text: "[World] ", color: "gold" }, { text, ...(color ? { color } : {}) }, ...parts])}`)); } catch { return false; }
  }

  /**
   * A line people with the kit's panels already have on screen or in the book (a period's brief, a tour stop, the
   * places, the project page): in chat only for a person whose client has no pack (Álvaro, 2026-12-21: "world msgs
   * are repetitive"). Without the kit, in chat as any line.
   */
  private tellUnlessShown(name: string, text: string): void {
    if (!this.kit) return this.tell(name, text);
    try { this.o.rcon(unpackedCommand(name, ["", { text: "[World] ", color: "gold" }, { text }])); } catch { /* offline */ }
  }

  /**
   * A World announcement about the schedule (a period begins, the bell, the night), for everyone online but the
   * people who see it on their panels; false without the kit, for the caller to announce it as before.
   */
  announceSchedule(text: string): boolean {
    if (!this.kit) return false;
    try { this.o.rcon(unpackedCommand("*", { text: `[World] ${text}` })); } catch { return false; }
    return true;
  }

  /** Stops watching; everyone back in survival; the zone fences taken down. */
  end(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    for (const p of this.names) if (this.mode.get(p) === "adventure") try { this.o.rcon(`gamemode survival ${p}`); } catch { /* offline */ }
    if (this.kit) try { this.o.rcon("simkit clear"); } catch { /* gone: the plugin forgets the run when the server stops */ }
    this.kit = false;
    for (const cmd of this.unmark) this.o.rcon(cmd);
    this.unmark = [];
  }
}


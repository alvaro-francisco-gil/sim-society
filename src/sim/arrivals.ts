/**
 * Who reached each period's room (`pnpm sim arrivals <run>`): an agent counts for a period if any of its
 * observations during it places it in that period's room, and its arrival is the first such one, in seconds
 * from the period's start. People are left out. A check of the campus's wayfinding, not the judge; with hunger, the
 * meals handed out, the food eaten and the time each was hungry follow, and with a team project, how far each team climbed its quests.
 * With exams (src/sim/exam.ts), what each student could lay alone and who told whom of the rule.
 * With grounds, what agents gathered and where, the shelf's reads and quests finished with a gathered piece.
 * Then each agent's turns: how many went to walking into rooms and to notes, and how many changed nothing (a walk already
 * under way or into the room one is in, a note already written or restating a line shown every turn: ActionResult.wasted; a collect
 * refused as nothing to gather is near: "nothing to gather near"); notes written beside an action (mind.notes "beside") are
 * counted apart, written and refused, since they spend no turn; and every hit, with who noticed it.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { nameWords } from "../world/buildings.js";
import { NOTHING_NEAR, dropOf } from "../world/grounds.js";
import { examLines } from "../analysis/exam.js";
import type { RunEvent } from "./log.js";

export interface PeriodArrivals { phase: string; room: string; agents: number; arrived: number; seconds: number[] }

interface Manifest { scenario: { agents: { name: string }[]; institution?: { timetable: { name: string; room?: string }[] } } }

export function arrivals(events: readonly RunEvent[], manifest: Manifest): PeriodArrivals[] {
  const rooms = new Map((manifest.scenario.institution?.timetable ?? []).flatMap((p) => p.room ? [[p.name, p.room] as const] : []));
  const agents = new Set(manifest.scenario.agents.map((a) => a.name));
  const out: PeriodArrivals[] = [];
  let cur: { p: PeriodArrivals; start: number; first: Map<string, number>; inRoom: RegExp } | undefined;
  const close = () => { if (cur) { cur.p.seconds = [...cur.first.values()].sort((a, b) => a - b); cur.p.arrived = cur.first.size; out.push(cur.p); } };
  for (const e of events) {
    if (e.type === "phase" && typeof e.name === "string") {
      close();
      const room = rooms.get(e.name.replace(/-\d+$/, ""));
      cur = room ? {
        p: { phase: e.name, room, agents: agents.size, arrived: 0, seconds: [] }, start: Number(e.t), first: new Map(),
        inRoom: new RegExp(`^You are in (the )?${nameWords(room).replace(/^the /, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[,.]`),
      } : undefined;
    } else if (cur && e.type === "observation" && agents.has(String(e.agent)) && !cur.first.has(String(e.agent))) {
      const place = (e.observation as { place?: string } | undefined)?.place ?? "";
      if (cur.inRoom.test(place)) cur.first.set(String(e.agent), Math.round((Number(e.t) - cur.start) / 1000));
    }
  }
  close();
  return out;
}

/** Each room's arrivals over the run's periods: arrived of expected. */
export function byRoom(periods: readonly PeriodArrivals[]): Map<string, { arrived: number; agents: number }> {
  const m = new Map<string, { arrived: number; agents: number }>();
  for (const p of periods) {
    const r = m.get(p.room) ?? { arrived: 0, agents: 0 };
    r.arrived += p.arrived; r.agents += p.agents;
    m.set(p.room, r);
  }
  return m;
}

/** With hunger (src/sim/hunger.ts): meals handed out and food eaten in each meal period, and each one's meals, food eaten,
 *  snacks and minutes hungry. Runs from before eating as Minecraft eats have no `eaten`. */
export function hungerLines(events: readonly RunEvent[], runDir: string): string[] {
  const path = join(runDir, "hunger.json");
  if (!existsSync(path)) return [];
  const h = JSON.parse(readFileSync(path, "utf8")) as { meal: string; meals: Record<string, number>; snacks: Record<string, number>; eaten?: Record<string, Record<string, number>>; hungryMinutes: Record<string, number> };
  const perPhase = new Map<string, { taken: number; eaten: number }>();
  let phase = "";
  for (const e of events) {
    if (e.type === "phase" && typeof e.name === "string") phase = e.name;
    else if (e.type === "world" && (e.hunger === "meal" || e.hunger === "ate") && (phase === h.meal || phase.startsWith(`${h.meal}-`))) {
      const c = perPhase.get(phase) ?? { taken: 0, eaten: 0 };
      if (e.hunger === "meal") c.taken++; else c.eaten++;
      perPhase.set(phase, c);
    }
  }
  const names = Object.keys(h.meals), total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
  const ate = (n: string) => Object.entries(h.eaten?.[n] ?? {}).map(([i, k]) => `${k} ${i}`).join(", ") || "nothing";
  return [
    "", `meals         ${[...perPhase].map(([p, c]) => `${p} ${c.taken} handed, ${c.eaten} eaten`).join("; ") || "none"}`,
    `              ${total(h.meals)} handed in all; food eaten ${names.reduce((a, n) => a + total(h.eaten?.[n] ?? {}), 0)} in all; ${total(h.snacks)} snacks`,
    ...names.map((n) => `${n.padEnd(12)}  ${h.meals[n]} meals, ate ${ate(n)}, ${h.snacks[n]} snacks, ${h.hungryMinutes[n]} min hungry`),
  ];
}

/**
 * With a team project (src/sim/project.ts): each team's highest quest reached, and each quest it finished, in which
 * period and how many seconds into it.
 */
export function questLines(events: readonly RunEvent[], runDir: string): string[] {
  const path = join(runDir, "project.json");
  if (!existsSync(path)) return [];
  const pj = JSON.parse(readFileSync(path, "utf8")) as { quests?: unknown[]; teams: { name: string }[]; reached?: Record<string, number>; done: Record<string, number> };
  const of = pj.quests?.length;
  const done = new Map<string, string[]>();
  let phase = "", start = 0;
  for (const e of events) {
    if (e.type === "phase" && typeof e.name === "string") { phase = e.name; start = Number(e.t); }
    else if (e.type === "world" && e.project === "done") {
      const team = String(e.team);
      done.set(team, [...(done.get(team) ?? []), `${e.quest ?? (done.get(team)?.length ?? 0) + 1} ${phase} +${Math.round((Number(e.t) - start) / 1000)} s`]);
    }
  }
  return ["", ...pj.teams.map((t) => {
    const reached = pj.reached?.[t.name], n = pj.done[t.name] ?? 0;
    const head = of && reached ? `${n >= of ? `all ${of} quests done` : `on quest ${reached} of ${of}`}, ${n} done` : `${n} done`;
    return `${t.name.padEnd(12)}  ${head}${done.get(t.name)?.length ? `: ${done.get(t.name)!.join(", ")}` : ""}`;
  })];
}

/** Why a result's turn changed nothing, when it did not. */
const wastedWhy = (e: RunEvent): string | undefined => (typeof e.wasted === "string" ? e.wasted : !e.ok && NOTHING_NEAR.test(String(e.message ?? "")) ? "nothing to gather near" : undefined);

/** A campus run in the numbers settings are compared by (`pnpm probe`): the share of turns that changed nothing, and what
 *  a change must not cost: quests done, arrivals at class and meals handed, each of how many. */
export interface CampusScore { turns: number; wasted: number; undecided: number; quests: number; questsOf: number; class: number; classOf: number; meals: number; mealsOf: number }

/** The score of a finished run, and beside it the times an agent gave no usable reply (in neither turns nor wasted); undefined for one without a timetable, a team project and hunger. */
export function campusScore(runDir: string): CampusScore | undefined {
  const read = (f: string) => (existsSync(join(runDir, f)) ? JSON.parse(readFileSync(join(runDir, f), "utf8")) : undefined);
  const project = read("project.json") as { quests?: unknown[]; teams: unknown[]; done: Record<string, number> } | undefined;
  const hunger = read("hunger.json") as { meal: string; meals: Record<string, number> } | undefined;
  const manifest = read("manifest.json") as Manifest | undefined;
  if (!project || !hunger || !manifest?.scenario.institution) return undefined;
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
  const of = (name: string) => arrivals(events, manifest).filter((p) => p.phase.replace(/-\d+$/, "") === name);
  const agents = events.filter((e) => !e.human && !e.skill), lessons = of("class"), lunches = of(hunger.meal);
  return {
    turns: agents.filter((e) => e.type === "action").length, wasted: agents.filter((e) => e.type === "result" && wastedWhy(e)).length,
    undecided: agents.filter((e) => e.type === "no_decision").length,
    quests: total(project.done), questsOf: project.teams.length * (project.quests?.length ?? 1),
    class: lessons.reduce((n, p) => n + p.arrived, 0), classOf: lessons.reduce((n, p) => n + p.agents, 0),
    meals: total(hunger.meals), mealsOf: lunches.reduce((n, p) => n + p.agents, 0),
  };
}

/** Each agent's turns: all, go_to_room, note, and wasted ones by why; a total line with shares of all turns. Notes
 *  beside an action follow, written and refused by why, when there are any. */
export function turnLines(events: readonly RunEvent[]): string[] {
  type Turns = { all: number; room: number; note: number; wasted: Record<string, number>; beside: number; refused: Record<string, number> };
  const per = new Map<string, Turns>();
  const of = (a: string) => per.get(a) ?? per.set(a, { all: 0, room: 0, note: 0, wasted: {}, beside: 0, refused: {} }).get(a)!;
  for (const e of events) {
    if (e.human || e.skill) continue;
    if (e.type === "action") {
      const t = of(String(e.agent)), name = (e.action as { action?: string } | undefined)?.action;
      t.all++;
      if (name === "go_to_room") t.room++;
      if (name === "note") t.note++;
    } else if (e.type === "note" && e.beside) {
      const t = of(String(e.agent));
      if (typeof e.refused === "string") t.refused[e.refused] = (t.refused[e.refused] ?? 0) + 1;
      else t.beside++;
    } else if (e.type === "result") {
      const why = wastedWhy(e);
      if (!why) continue;
      const w = of(String(e.agent)).wasted;
      w[why] = (w[why] ?? 0) + 1;
    }
  }
  if (!per.size) return [];
  const sum = (k: (t: Turns) => number) => [...per.values()].reduce((n, t) => n + k(t), 0);
  const wasted = (w: Record<string, number>) => Object.values(w).reduce((a, b) => a + b, 0);
  const words = (w: Record<string, number>) => Object.entries(w).map(([k, n]) => `${n} ${k}`).join(", ");
  const pct = (n: number, all: number) => `${all ? Math.round((n / all) * 100) : 0}%`;
  const all = sum((t) => t.all), room = sum((t) => t.room), note = sum((t) => t.note), w = sum((t) => wasted(t.wasted));
  const total: Record<string, number> = {};
  for (const t of per.values()) for (const [k, n] of Object.entries(t.wasted)) total[k] = (total[k] ?? 0) + n;
  const besides = sum((t) => t.beside), refused: Record<string, number> = {};
  for (const t of per.values()) for (const [k, n] of Object.entries(t.refused)) refused[k] = (refused[k] ?? 0) + n;
  const notRefused = wasted(refused);
  const besideLines = besides + notRefused ? [`notes beside  ${besides} written, ${notRefused} refused${notRefused ? `: ${words(refused)}` : ""}`] : [];
  return ["", `turns         ${all} actions: go_to_room ${room} (${pct(room, all)}), note ${note} (${pct(note, all)}), wasted ${w} (${pct(w, all)})${w ? `: ${words(total)}` : ""}`,
    ...[...per].map(([n, t]) => `${n.padEnd(12)}  ${t.all} actions, go_to_room ${t.room}, note ${t.note}, wasted ${wasted(t.wasted)}${wasted(t.wasted) ? ` (${words(t.wasted)})` : ""}`), ...besideLines];
}

/** Within this many blocks of a patch's middle, one has walked to it. */
const AT_PATCH_BLOCKS = 16;

/**
 * With grounds (src/world/grounds.ts): the blocks agents gathered, by block and by patch, and how many stood on a
 * building's footprint (none should); the shelf's reads that taught something and those that taught nothing; who read
 * the field guide and then walked to a patch; restarts; and the quests a team finished with a gathered piece (a member
 * gathered, between the quest's deal and its finish, an item the quest is made of); and how many blocks each night put back.
 */
export function groundsLines(events: readonly RunEvent[], manifest: { scenario: { project?: { quests: { make: string; steps: { item: string }[]; pieces: { items?: Record<string, number> }[] }[] } } }): string[] {
  const patches = (events.find((e) => e.type === "world" && Array.isArray(e.grounds))?.grounds ?? []) as { name: string; x: number; z: number }[];
  if (!patches.length) return [];
  const boxes = ((events.find((e) => e.type === "world" && Array.isArray(e.buildings))?.buildings ?? []) as { bounds: { x1: number; z1: number; x2: number; z2: number } }[]).map((b) => b.bounds);
  const teams = ((events.find((e) => e.type === "world" && e.project === "teams")?.teams ?? []) as { name: string; members: string[] }[]);
  const teamOf = (n: string) => teams.find((t) => t.members.includes(n))?.name;
  const nearest = (p: { x: number; z: number }) => patches.map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).sort((a, b) => a.d - b.d)[0];
  const byBlock: Record<string, number> = {}, byPatch: Record<string, number> = {};
  let inside = 0, taught = 0, nothing = 0, restarts = 0;
  const refills: string[] = [];
  const guided = new Map<string, number>(), walked = new Set<string>();
  const quests = manifest.scenario.project?.quests ?? [];
  const questItems = (k: number) => new Set([...(quests[k]?.pieces ?? []).flatMap((x) => Object.keys(x.items ?? {})), ...(quests[k]?.steps ?? []).map((st) => st.item)]);
  const since = new Map<string, number>(), gathered: { team?: string; item: string; t: number }[] = [];
  let withGathered = 0, done = 0;
  for (const e of events) {
    const t = Number(e.t);
    if (e.type === "result" && !e.human && Array.isArray(e.gathered)) for (const c of e.gathered as { block: string; x: number; z: number }[]) {
      byBlock[c.block] = (byBlock[c.block] ?? 0) + 1;
      const n = nearest(c);
      byPatch[n.d <= AT_PATCH_BLOCKS ? n.q.name : "elsewhere"] = (byPatch[n.d <= AT_PATCH_BLOCKS ? n.q.name : "elsewhere"] ?? 0) + 1;
      if (boxes.some((b) => c.x >= b.x1 && c.x <= b.x2 && c.z >= b.z1 && c.z <= b.z2)) inside++;
      gathered.push({ team: teamOf(String(e.agent)), item: dropOf(c.block), t });
    } else if (e.type === "world" && e.project === "read") {
      if ((e.taught as string[] | undefined)?.length) taught++; else nothing++;
      if ((e.taught as string[] | undefined)?.includes("guide") && !guided.has(String(e.agent))) guided.set(String(e.agent), t);
    } else if (e.type === "world" && e.grounds === "refill") refills.push(`night ${e.night} ${e.placed}${e.onPlayer ? ` (${e.onPlayer} under someone)` : ""}`);
    else if (e.type === "world" && e.project === "restart") restarts++;
    else if (e.type === "world" && e.project === "deal") since.set(`${e.team}:${e.quest}`, t);
    else if (e.type === "world" && e.project === "done") {
      done++;
      const from = since.get(`${e.team}:${e.quest}`) ?? 0, items = questItems(Number(e.quest) - 1);
      if (gathered.some((g) => g.team === e.team && g.t >= from && items.has(g.item))) withGathered++;
    } else if (e.type === "observation" && guided.has(String(e.agent)) && Number(e.t) > guided.get(String(e.agent))!) {
      const p = (e.observation as { position?: { x: number; z: number } } | undefined)?.position;
      if (p && nearest(p).d <= AT_PATCH_BLOCKS) walked.add(String(e.agent));
    }
  }
  const words = (r: Record<string, number>) => Object.entries(r).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  return ["", `gathered      ${Object.values(byBlock).reduce((a, b) => a + b, 0)} blocks by agents: ${words(byBlock)}; where: ${words(byPatch)}; on a building: ${inside}`,
    `refilled      ${refills.join(", ") || "never"}`,
    `shelf         ${taught} reads taught something, ${nothing} nothing new; ${guided.size} read the field guide, ${walked.size} of them then walked to a patch`,
    `quests        ${withGathered} of ${done} finished with a gathered piece; ${restarts} started over`];
}

/** Every hit (src/world/hits.ts): who hit whom, in which period, and who felt, saw or heard it. */
export function hitLines(events: readonly RunEvent[]): string[] {
  let phase = "";
  const out: string[] = [];
  for (const e of events) {
    if (e.type === "phase" && typeof e.name === "string") phase = e.name;
    else if (e.type === "hit") {
      const p = (e.perceived as { name: string; how: string }[] | undefined) ?? [];
      const how = (k: string) => p.filter((x) => x.how === k).map((x) => x.name);
      out.push(`${phase.padEnd(12)}  ${e.agent} hit ${e.victim}: ${["felt", "saw", "heard"].map((k) => `${k} ${how(k).join(", ") || "-"}`).join("; ")}`);
    }
  }
  return out.length ? ["", "hits", ...out] : [];
}

export function arrivalsReport(runDir: string): string {
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const manifest = JSON.parse(readFileSync(join(runDir, "manifest.json"), "utf8"));
  const periods = arrivals(events, manifest as Manifest);
  return [
    ...periods.map((p) => `${p.phase.padEnd(12)} ${p.room.padEnd(14)} ${p.arrived}/${p.agents}  arrived at s: ${p.seconds.join(" ")}`),
    "",
    ...[...byRoom(periods)].map(([room, r]) => `${room.padEnd(14)} ${r.arrived}/${r.agents}`),
    ...hungerLines(events, runDir),
    ...questLines(events, runDir),
    ...examLines(events),
    ...groundsLines(events, manifest),
    ...turnLines(events),
    ...hitLines(events),
  ].join("\n");
}

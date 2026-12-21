/**
 * Who reached each period's room (`pnpm sim arrivals <run>`): an agent counts for a period if any of its
 * observations during it places it in that period's room, and its arrival is the first such one, in seconds
 * from the period's start. People are left out. A check of the campus's wayfinding, not the judge; with hunger, the
 * meals handed out, the food eaten and the time each was hungry follow, and with a team project, how far each team climbed its quests.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { nameWords } from "../world/buildings.js";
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

export function arrivalsReport(runDir: string): string {
  const events = readFileSync(join(runDir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
  const periods = arrivals(events, JSON.parse(readFileSync(join(runDir, "manifest.json"), "utf8")) as Manifest);
  return [
    ...periods.map((p) => `${p.phase.padEnd(12)} ${p.room.padEnd(14)} ${p.arrived}/${p.agents}  arrived at s: ${p.seconds.join(" ")}`),
    "",
    ...[...byRoom(periods)].map(([room, r]) => `${room.padEnd(14)} ${r.arrived}/${r.agents}`),
    ...hungerLines(events, runDir),
    ...questLines(events, runDir),
  ].join("\n");
}

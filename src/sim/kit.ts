/**
 * The student kit, from the engine's side (docs/playing-the-features.md). Our Paper plugin
 * (infra/minecraft/plugin) gives each person in a run a book of menus, a compass, a sidebar, a boss bar per
 * period and labels over the rooms' doors. The plugin knows nothing of the run's rules: this file tells it,
 * over RCON (`simkit ...`), who the people are and what to show, and collects their clicks (`simkit poll`).
 * A click arrives as the `!` line the person could have typed (`!pay Ana 3`), and PeopleRules handles it as
 * it handles a typed one: one code path for rules, refusals and logs.
 */
import type { Period } from "./institution.js";
import { type PlacedBuilding, type PlacedRoom, roomAt, roomWords } from "../world/buildings.js";
import { KIND_BLOCKS, dropOf } from "../world/grounds.js";

type Pos = { x: number; y: number; z: number };

/** "classroom-1" as "Classroom 1", as the plugin writes a room's name. */
export const roomTitle = (name: string): string => {
  const w = name.replace(/-/g, " ");
  return w[0].toUpperCase() + w.slice(1);
};

/** The `!` lines people clicked, from `simkit poll`'s output: one `<name> <line>` per line. */
export function parsePoll(out: string): { name: string; line: string }[] {
  return out.split("\n").flatMap((l) => {
    const m = /^(\S+) (!.*\S)\s*$/.exec(l);
    return m ? [{ name: m[1], line: m[2] }] : [];
  });
}

/** What people ate, from `simkit poll`'s output: one `<name> ate <item> <food bar after>` per line (Food.java). */
export function parseEaten(out: string): { name: string; item: string; level: number }[] {
  return out.split("\n").flatMap((l) => {
    const m = /^(\S+) ate ([a-z_]+) (\d+)\s*$/.exec(l);
    return m ? [{ name: m[1], item: m[2], level: Number(m[3]) }] : [];
  });
}

/**
 * Where a label over a doorway floats: above its opening, half a block out on the side away from the
 * room, so a person walking the corridor reads it before going in. A doorway with the room on no side
 * (a corner) keeps its own cell.
 */
export function labelSpot(room: PlacedRoom, door: Pos): Pos {
  const inRoom = (x: number, z: number) => room.boxes.some(([x1, y1, z1, x2, y2, z2]) => x >= x1 && x <= x2 && z >= z1 && z <= z2 && door.y >= y1 && door.y <= y2);
  const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dz]) => inRoom(door.x + dx, door.z + dz));
  const [ox, oz] = side ? [-side[0] * 0.7, -side[1] * 0.7] : [0, 0];
  return { x: door.x + 0.5 + ox, y: door.y + 2.15, z: door.z + 0.5 + oz };
}

/** One room's doorways closer than this keep one label: a corridor of doors read as a row of the same name. */
export const LABEL_SAME_ROOM_BLOCKS = 6;
/** Labels of different rooms closer than this (sideways, at one height) would overlap at the kit's scale (Hud.java). */
export const LABEL_APART_BLOCKS = 3;
/** How far a label is raised over another it would overlap: one line of text at the kit's scale, and a gap. */
export const LABEL_STACK_BLOCKS = 0.5;

/**
 * The labels of every named room: one over each doorway, or one above its entry when it has none. A room's doorways
 * close together share one label, and the label of a room whose doorway sits beside another room's is raised over it,
 * so no two overlap (Álvaro, 2026-12-20: the names in the middle of the university were hard to read).
 */
export function roomLabels(rooms: Iterable<PlacedRoom>): { at: Pos; text: string }[] {
  const out: { at: Pos; text: string }[] = [];
  for (const r of rooms) {
    if (!r.name) continue;
    const text = roomTitle(r.name);
    const mine: Pos[] = [];
    const spots = r.doorCells.length ? r.doorCells.map((d) => labelSpot(r, d)) : [{ x: r.entry.x + 0.5, y: r.entry.y + 2.2, z: r.entry.z + 0.5 }];
    for (const at of spots) {
      if (mine.some((m) => Math.abs(m.y - at.y) < 2 && Math.hypot(m.x - at.x, m.z - at.z) < LABEL_SAME_ROOM_BLOCKS)) continue;
      mine.push(at);
      const spot = { ...at };
      while (out.some((o) => Math.abs(o.at.y - spot.y) < LABEL_STACK_BLOCKS && Math.hypot(o.at.x - spot.x, o.at.z - spot.z) < LABEL_APART_BLOCKS)) spot.y += LABEL_STACK_BLOCKS;
      out.push({ at: spot, text });
    }
  }
  return out;
}

/** What the title says as a period starts: its name, and its room or the first words of its brief. */
export function periodTitle(p: Period): { title: string; subtitle: string } {
  const brief = p.brief?.["*"] ?? Object.values(p.brief ?? {})[0] ?? "";
  const subtitle = p.room ? `Go to ${roomWords({ name: p.room, kind: "room" } as PlacedRoom)}` : /^[^:.!?]*/.exec(brief)![0].trim();
  return { title: roomTitle(p.name), subtitle };
}

/** How far from a named room's cells, on its floor, still counts as in it: a raised back row or a desk is no room's. */
export const NEAR_ROOM_BLOCKS = 3;

/**
 * Where a person stands, in the words of the profile: the named room they are in, a corridor, else the named room
 * within NEAR_ROOM_BLOCKS on their floor (a schematic room is only its walkable cells, so furniture and raised rows
 * belong to none), else "Indoors" under a building's roof or on its footprint, else "Outdoors". Never "unnamed space".
 */
export function whereWords(buildings: readonly PlacedBuilding[], at: Pos): string {
  let corridor = false, indoors = false, best: { d: number; room: PlacedRoom } | undefined;
  const y = Math.floor(at.y);
  for (const b of buildings) if (b.kind === "schematic") {
    const r = roomAt(b, at);
    if (r?.name) return roomTitle(roomWords(r).replace(/^the /, ""));
    if (r) indoors = true;
    if (r?.kind === "corridor") corridor = true;
    if (at.x >= b.x1 && at.x < b.x2 + 1 && at.z >= b.z1 && at.z < b.z2 + 1) indoors = true;
    for (const room of b.rooms) {
      if (!room.name || Math.abs(room.y - y) > 2) continue;
      for (const [x1, , z1, x2, , z2] of room.boxes) {
        const d = Math.hypot(Math.max(x1 - at.x, 0, at.x - (x2 + 1)), Math.max(z1 - at.z, 0, at.z - (z2 + 1)));
        if (d <= NEAR_ROOM_BLOCKS && (!best || d < best.d)) best = { d, room };
      }
    }
  }
  if (corridor) return "Corridor";
  if (best) return roomTitle(roomWords(best.room).replace(/^the /, ""));
  return indoors ? "Indoors" : "Outdoors";
}

/** What the run knows about its places, for the kit: its named rooms, each person's home, the signs on the way. */
export interface KitPlaces {
  rooms: Map<string, PlacedRoom>;
  buildings: readonly PlacedBuilding[];
  homes: Record<string, string>;
  signs?: Sign[];
  /** Each team room's crafting table, where its blackboard hangs (src/sim/project.ts, board). */
  tables?: Map<string, Pos>;
}

/** A sign at a turn of the way to a room, facing whoever walks there: yaw as Minecraft's (0 faces south, +z). */
export interface Sign { at: Pos; yaw: number; lines: string[] }

/** The four ways along a floor, as (dx, dz). */
type Heading = [number, number];
const headingOf = (a: Pos, b: Pos): Heading | undefined => {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx === 0 && dz === 0) return undefined;
  return Math.abs(dx) >= Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
};
const same = (a?: Heading, b?: Heading) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
/** The yaw of something facing (dx, dz). */
const yawFacing = ([dx, dz]: Heading) => ((Math.round(Math.atan2(-dx, dz) * 180 / Math.PI) % 360) + 360) % 360;

/**
 * Signs along one walk to a room, from the path a body's pathfinder plans (src/world/minecraft/body.ts): one
 * where the way turns ("Library: turn left") and one where it starts up or down a floor ("Library: upstairs"),
 * each facing the walker, at head height, at least `gap` steps apart. Headings are read `look` steps ahead,
 * so a path's zigzags are not turns. The first and last few steps (inside the rooms) get none.
 */
export function signsAlong(path: readonly Pos[], label: string, o: { look?: number; gap?: number } = {}): Sign[] {
  const look = o.look ?? 3, gap = o.gap ?? 4, out: Sign[] = [];
  const ahead = (i: number) => headingOf(path[i], path[Math.min(i + look, path.length - 1)]);
  let was = ahead(0), last = -gap, climbing = false;
  for (let i = 2; i < path.length - look; i++) {
    const h = ahead(i), dy = path[i + 2] ? path[i + 2].y - path[i].y : 0;
    const sign = (turn: string | undefined, stairs: string | undefined, facing: Heading) => {
      if (i - last < gap) return;
      out.push({ at: { x: path[i].x + 0.5, y: path[i].y + 2, z: path[i].z + 0.5 }, yaw: yawFacing([-facing[0], -facing[1]] as Heading), lines: [signText(label, turn, stairs)] });
      last = i;
    };
    const turn = (to: Heading | undefined) => {
      if (!to || !was || same(to, was)) return undefined;
      const cross = was[0] * to[1] - was[1] * to[0];
      return cross > 0 ? "turn right" : cross < 0 ? "turn left" : "turn back";
    };
    if (!climbing && Math.abs(dy) >= 1 && was) {
      const t = turn(h);
      sign(t, dy > 0 ? "upstairs" : "downstairs", was);
      climbing = true;
      if (h) was = h;
    } else if (climbing && dy === 0 && path[i + 1].y === path[i].y) climbing = false;
    if (h && was && !same(h, was) && same(h, ahead(i + 1))) {
      if (!climbing) sign(turn(h), undefined, was);
      was = h;
    } else if (!was) was = h;
  }
  return out;
}

/** A sign's line, short enough to read at a glance: "← Library", "Hall →", "← Library, upstairs", "Canteen: turn back". */
export function signText(label: string, turn?: string, stairs?: string): string {
  const way = turn === "turn left" ? `← ${label}` : turn === "turn right" ? `${label} →` : turn ? `${label}: ${turn}` : label;
  return stairs ? `${way}, ${stairs}` : way;
}

/** Signs of several walks, those at one spot facing one way merged into one with every line. */
export function mergeSigns(signs: readonly Sign[]): Sign[] {
  const out: Sign[] = [];
  for (const s of signs) {
    const there = out.find((o) => o.yaw === s.yaw && Math.hypot(o.at.x - s.at.x, o.at.y - s.at.y, o.at.z - s.at.z) < 2);
    if (!there) out.push({ ...s, lines: [...s.lines] });
    else for (const l of s.lines) if (!there.lines.includes(l)) there.lines.push(l);
  }
  return out;
}

/** The kit's setup, as the commands that give it to the plugin. */
export function setupCommands(o: {
  people: string[]; currency?: string; radius?: number; shop?: { item: string; price: number }[];
  timetable?: readonly Period[]; places?: KitPlaces; travel?: "walk" | "teleport";
  /** The presentation day's stops, in order (src/sim/presentation.ts). */
  tour?: readonly string[];
  /** A team project's period: held in each person's team room, which the panel shows (src/sim/project.ts). */
  projectPeriod?: string;
  /** The run's lead role and who holds it: gold in people's chat, "Prof." over their head. */
  lead?: { role: string; names: string[] };
}): string[] {
  return [
    "simkit clear",
    ...(o.currency ? [`simkit currency ${o.currency}`] : []),
    ...(o.radius ? [`simkit radius ${o.radius}`] : []),
    ...(o.shop ?? []).map((s) => `simkit shop ${s.item} ${s.price}`),
    ...(o.timetable ?? []).map((p) => `simkit timetable ${p.name} ${p.seconds} ${p.name === o.projectPeriod ? "@team" : p.room ?? "-"}`),
    ...[...(o.places?.rooms.values() ?? [])].map((r) => `simkit room ${r.name} ${r.entry.x} ${r.entry.y} ${r.entry.z} ${r.storey ?? "-"}`),
    ...roomLabels(o.places?.rooms.values() ?? []).map((l) => `simkit label ${round(l.at.x)} ${round(l.at.y)} ${round(l.at.z)} ${l.text}`),
    ...(o.places?.signs ?? []).map((g) => `simkit sign ${round(g.at.x)} ${round(g.at.y)} ${round(g.at.z)} ${g.yaw} ${g.lines.join("|")}`),
    ...(o.travel === "teleport" ? ["simkit travel teleport"] : []),
    ...(o.tour?.length ? [`simkit tour ${o.tour.join(" ")}`] : []),
    ...(o.lead?.names.length ? [`simkit lead ${o.lead.role} ${o.lead.names.join(" ")}`] : []),
    ...o.people.map((p) => `simkit person ${p}`),
  ];
}

const round = (n: number) => Math.round(n * 100) / 100;

/** One person's sidebar and compass; with a team project, their team, its page in the book and their teammates. */
export function stateCommand(name: string, s: {
  coins?: number; role?: string; period?: string; room?: string; target?: string;
  /** Who they may speak to now ("free", "whisper to teacher only"), and whether a public line would be heard: the
   *  plugin holds back one that would not, so nobody's chat shows what the agents never heard. */
  talk?: string; say?: boolean;
  team?: string; teamRoom?: string; quest?: string; project?: string[]; mates?: string[];
  /** The meal is theirs to take here and now: the book shows "Take a meal" (src/sim/hunger.ts). */
  meal?: boolean;
}): string {
  return `simkit state ${name} ${JSON.stringify(s)}`;
}

/** A period, a tour stop or the night begins: its title, the boss bar's countdown, and the day for the schedule panel. */
export function periodCommand(name: string, seconds: number, title: string, subtitle: string, day?: number): string {
  return `simkit period ${JSON.stringify({ name, seconds, title, subtitle, ...(day !== undefined ? { day } : {}) })}`;
}

/** The passing bell: a sound and a title for the next period, which the schedule panel counts down to. */
export function bellCommand(next: string, seconds: number, room?: string): string {
  return `simkit bell ${JSON.stringify({ next, seconds, title: `Next: ${roomTitle(next)}`, subtitle: `${room ? `${roomTitle(room)} ` : ""}in 0:${String(seconds).padStart(2, "0")}` })}`;
}

/**
 * A line of the schedule (a period begins, the bell, the night) for whoever does not see it on the panels: every
 * agent, and people whose client has no pack. to: a name, or "*" for everyone online. The line is a chat
 * component, as tellraw takes it.
 */
export function unpackedCommand(to: string, line: unknown): string {
  return `simkit unpacked ${to} ${JSON.stringify(line)}`;
}

/** A title on every person's screen (a tour stop's room). */
export function titleCommand(title: string, subtitle: string): string {
  return `simkit title ${JSON.stringify({ title, subtitle })}`;
}

/** The way to a person's compass target, drawn on the floor while they hold the compass: block cells, in order. */
export function trailCommand(name: string, path: readonly Pos[]): string {
  return `simkit trail ${name} ${path.map((p) => `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`).join(" ")}`.trimEnd();
}

/** Who holds the compass now, from `simkit holding`: `holding=Me,You`. */
export const parseHolding = (out: string): string[] => /^holding=(.*)$/m.exec(out)?.[1].split(",").filter(Boolean) ?? [];

/**
 * The grounds' rules for the plugin (Grounds.java): each building's footprint, where no block breaks; the blocks that
 * break at once by hand with their drop (src/world/grounds.ts); then on, which also stops any block being placed.
 */
export function groundsCommands(buildings: readonly { x1: number; z1: number; x2: number; z2: number }[]): string[] {
  return [
    "simkit grounds off",
    ...buildings.map((b) => `simkit grounds building ${b.x1} ${b.z1} ${b.x2} ${b.z2}`),
    ...Object.values(KIND_BLOCKS).flat().map((b) => `simkit grounds drop ${b} ${dropOf(b)}`),
    "simkit grounds on",
  ];
}

/** A team room's blackboard: the lines over its crafting table, for people only (Hud.java); `|` breaks a line. */
export function boardCommand(room: string, table: Pos, lines: readonly string[]): string {
  return `simkit board ${room} ${table.x + 0.5} ${table.y + 1.4} ${table.z + 0.5} ${lines.map((l) => l.replace(/\|/g, "/")).join("|")}`;
}

/** Is the plugin there? `simkit status` answers `people=...`; anything else means no kit. */
export const kitAnswers = (statusOut: string): boolean => statusOut.startsWith("people=");

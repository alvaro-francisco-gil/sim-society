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

/** The labels of every named room: one over each doorway, or one above its entry when it has none. */
export function roomLabels(rooms: Iterable<PlacedRoom>): { at: Pos; text: string }[] {
  const out: { at: Pos; text: string }[] = [];
  for (const r of rooms) {
    if (!r.name) continue;
    const text = roomTitle(r.name);
    // One label per doorway: the second cell of a double door is skipped.
    const doors = r.doorCells.filter((d, i) => !r.doorCells.slice(0, i).some((e) => e.y === d.y && Math.abs(e.x - d.x) + Math.abs(e.z - d.z) === 1));
    if (doors.length) for (const d of doors) out.push({ at: labelSpot(r, d), text });
    else out.push({ at: { x: r.entry.x + 0.5, y: r.entry.y + 2.2, z: r.entry.z + 0.5 }, text });
  }
  return out;
}

/** What the title says as a period starts: its name, and its room or the first words of its brief. */
export function periodTitle(p: Period): { title: string; subtitle: string } {
  const brief = p.brief?.["*"] ?? Object.values(p.brief ?? {})[0] ?? "";
  const subtitle = p.room ? `Go to ${roomWords({ name: p.room, kind: "room" } as PlacedRoom)}` : /^[^:.!?]*/.exec(brief)![0].trim();
  return { title: roomTitle(p.name), subtitle };
}

/** Where a person stands, in the words of the sidebar: the room's name, or outdoors. */
export function whereWords(buildings: readonly PlacedBuilding[], at: Pos): string {
  for (const b of buildings) if (b.kind === "schematic") {
    const r = roomAt(b, at);
    if (r) return roomTitle(roomWords(r).replace(/^the /, ""));
  }
  return "outdoors";
}

/** What the run knows about its places, for the kit: its named rooms and each person's home. */
export interface KitPlaces {
  rooms: Map<string, PlacedRoom>;
  buildings: readonly PlacedBuilding[];
  homes: Record<string, string>;
}

/** The kit's setup, as the commands that give it to the plugin. */
export function setupCommands(o: {
  people: string[]; currency?: string; radius?: number; shop?: { item: string; price: number }[];
  timetable?: readonly Period[]; places?: KitPlaces;
}): string[] {
  return [
    "simkit clear",
    ...(o.currency ? [`simkit currency ${o.currency}`] : []),
    ...(o.radius ? [`simkit radius ${o.radius}`] : []),
    ...(o.shop ?? []).map((s) => `simkit shop ${s.item} ${s.price}`),
    ...(o.timetable ?? []).map((p) => `simkit timetable ${p.name} ${p.seconds} ${p.room ?? "-"}`),
    ...[...(o.places?.rooms.values() ?? [])].map((r) => `simkit room ${r.name} ${r.entry.x} ${r.entry.y} ${r.entry.z} ${r.storey ?? "-"}`),
    ...roomLabels(o.places?.rooms.values() ?? []).map((l) => `simkit label ${round(l.at.x)} ${round(l.at.y)} ${round(l.at.z)} ${l.text}`),
    ...o.people.map((p) => `simkit person ${p}`),
  ];
}

const round = (n: number) => Math.round(n * 100) / 100;

/** One person's sidebar and compass. */
export function stateCommand(name: string, s: { coins?: number; role?: string; period?: string; room?: string; target?: string }): string {
  return `simkit state ${name} ${JSON.stringify(s)}`;
}

export function periodCommand(name: string, seconds: number, title: string, subtitle: string): string {
  return `simkit period ${JSON.stringify({ name, seconds, title, subtitle })}`;
}

/** Is the plugin there? `simkit status` answers `people=...`; anything else means no kit. */
export const kitAnswers = (statusOut: string): boolean => statusOut.startsWith("people=");

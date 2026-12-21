/**
 * The presentation day: an optional day 0 (`days.presentation`), as a university holds one, before the
 * timetable starts. The lead role (the teacher) leads everyone room by room along the rooms the timetable is
 * held in, in the order the day first uses them. At each stop the World names the room, its floor and what it
 * is next to or above; people see it as a title (src/sim/people.ts), and every agent finds it written in its
 * notebook, which carries it across the nights (docs/memory.md). A night follows, then day 1.
 */
import type { Period } from "./institution.js";
import type { Phase } from "./run.js";
import { type PlacedRoom, nameWords } from "../world/buildings.js";

/** How long one stop of the tour lasts: a walk across the campus and a moment there. */
export const TOUR_STOP_SECONDS = 60;

export interface TourStop { room: string; periods: string[]; offers?: string }

/** The rooms the timetable is held in, in the order a day first uses them, each with its periods; then the rooms a
 *  period offers to choose from (Period.places) that no period is held in, each with what it offers. */
export function tourStops(timetable: readonly Period[]): TourStop[] {
  const out: TourStop[] = [];
  for (const p of timetable) if (p.room) {
    const stop = out.find((s) => s.room === p.room);
    if (stop) stop.periods.push(p.name); else out.push({ room: p.room, periods: [p.name] });
  }
  for (const p of timetable) for (const [room, offers] of Object.entries(p.places ?? {}))
    if (!out.some((s) => s.room === room)) out.push({ room, periods: [], offers: `${offers}, for ${p.name}` });
  return out;
}

/** A room's middle, in blocks. */
function middle(r: PlacedRoom): { x: number; z: number } {
  const xs = r.boxes.flatMap((b) => [b[0], b[3] + 1]), zs = r.boxes.flatMap((b) => [b[2], b[5] + 1]);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 };
}

const overlaps = (a: PlacedRoom, b: PlacedRoom) => a.boxes.some(([ax1, , az1, ax2, , az2]) =>
  b.boxes.some(([bx1, , bz1, bx2, , bz2]) => ax1 <= bx2 && bx1 <= ax2 && az1 <= bz2 && bz1 <= az2));

/**
 * Where a room is, in words a newcomer can use: its floor, and the named room right under it ("above the
 * hall"), else the nearest named room on its floor ("next to classroom 1"). Rooms in `first` (the tour's
 * other stops) are named before any other.
 */
export function landmark(room: PlacedRoom, others: readonly PlacedRoom[], first: readonly string[] = []): string {
  const floor = room.storey === null ? "below the ground" : `floor ${room.storey}`;
  const named = others.filter((o) => o.name && o.name !== room.name);
  const rank = (o: PlacedRoom) => (first.includes(o.name!) ? 0 : 1);
  const below = named.filter((o) => o.y < room.y && overlaps(o, room)).sort((a, b) => rank(a) - rank(b) || b.y - a.y)[0];
  if (below) return `${floor}, above ${nameWords(below.name!)}`;
  const m = middle(room), dist = (o: PlacedRoom) => { const n = middle(o); return Math.hypot(n.x - m.x, n.z - m.z); };
  const beside = named.filter((o) => o.storey === room.storey && dist(o) <= 40).sort((a, b) => rank(a) - rank(b) || dist(a) - dist(b))[0];
  return beside ? `${floor}, next to ${nameWords(beside.name!)}` : floor;
}

/**
 * The tour as phases, one per stop. `leads` names who holds the lead role when a phase starts (roles are set
 * after phases are made); `say` is the World's voice; `log` records each stop for people's kit.
 */
export function tourPhases(o: {
  timetable: readonly Period[]; rooms: ReadonlyMap<string, PlacedRoom>; agents: string[];
  leads: () => { role: string; names: string[] }; say: (text: string) => void; log: (e: Record<string, unknown>) => void;
}): Phase[] {
  const stops = tourStops(o.timetable), all = [...o.rooms.values()];
  return stops.map((stop, i): Phase => {
    const room = o.rooms.get(stop.room);
    if (!room) throw new Error(`the presentation day stops at ${stop.room}, which is not a named room of this world`);
    const words = nameWords(stop.room);
    const where = landmark(room, all, stops.map((s) => s.room));
    const what = stop.offers ? `here is ${stop.offers}` : `${listed(stop.periods)} ${stop.periods.length > 1 ? "are" : "is"} held here`;
    const lead = () => { const l = o.leads(); return `the ${l.role}${l.names.length ? ` (${l.names.join(", ")})` : ""}`; };
    return {
      name: `tour-${stop.room}`, seconds: TOUR_STOP_SECONDS, agents: o.agents, keepMemory: true,
      brief: (a) => o.leads().names.includes(a)
        ? `Presentation day: lead everyone to ${words}, stop ${i + 1} of ${stops.length} of the tour. Go to ${stop.room} now, and tell them that ${what}.`
        : `Presentation day: follow ${lead()} on a tour of the campus, stop ${i + 1} of ${stops.length}: ${words}. Go to ${stop.room} now.`,
      opening: `Presentation day, stop ${i + 1} of ${stops.length}: everyone goes to ${words} with ${lead()}.`,
      before: async () => o.log({ type: "tour", kind: "stop", room: stop.room, stop: i + 1, of: stops.length, seconds: TOUR_STOP_SECONDS }),
      after: async () => {
        const text = `This is ${words}: ${where}. ${what[0].toUpperCase()}${what.slice(1)}.`;
        o.say(text);
        o.log({ type: "tour", kind: "here", room: stop.room, where, text });
      },
      remember: `Presentation day: ${words} is on ${where}; ${what}.`,
    };
  });
}

/** "a", "a and b", "a, b and c". */
export function listed(xs: readonly string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`;
}

import { type Exam, type ExamRoom, examSkill } from "../../sim/exam.js";
import { padView } from "../../sim/teach.js";
import { WOOL } from "../minecraft/pad.js";
import { type Spot, TextPad, type TextWorld } from "./world.js";

/** How far east of the placement centre the exam's pads lie: past sight, hearing and every building. */
export const EXAM_BLOCKS_AWAY = 1000;

/** The exam's pads on the plane (src/sim/exam.ts): one per agent, `spacing` blocks apart, as teach-skill lays them. */
export function textExamRoom(e: Exam, world: TextWorld, names: readonly string[]): ExamRoom {
  const ground = examSkill(e).testGround;
  const pads = new Map(names.map((n, i) => [n, new TextPad(`exam-${n}`, { x: EXAM_BLOCKS_AWAY, z: e.spacing * i }, e.slots, ground)]));
  const kept = new Map<string, { pos: Spot; inventory: Record<string, number>; facing?: Spot; pads: TextPad[]; worldStatus?: () => string[] }>();
  return {
    seat(who) {
      for (const n of who) {
        const me = world.body(n), pad = pads.get(n)!;
        if (!me) continue;
        kept.set(n, { pos: me.pos, inventory: me.inventory, facing: me.facing, pads: me.pads, worldStatus: me.worldStatus });
        pad.clear();
        me.pos = pad.front;
        me.facing = undefined;
        me.inventory = Object.fromEntries(WOOL.slice(0, e.kinds).map((k) => [k, e.slots]));
        me.pads = [pad];
        me.worldStatus = () => [`your pad: ${padView(pad.read(), e.countedPad)}`];
      }
      return who.filter((n) => !kept.has(n));
    },
    read: (n) => (world.body(n) ? pads.get(n)?.read() : undefined),
    leave(who) {
      for (const n of who) { const me = world.body(n), was = kept.get(n); if (me && was) Object.assign(me, was); }
      kept.clear();
    },
  };
}

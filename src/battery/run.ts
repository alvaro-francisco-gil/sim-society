/** A test of the battery (src/battery/game.ts) in the text twin: its stages as the run's phases, its walls as pads. */
import { TextPad, type Point, type TextBody, type TextWorld } from "../world/text/world.js";
import type { RunLog } from "../sim/log.js";
import { night } from "../sim/days.js";
import type { Phase } from "../sim/run.js";
import { type SeededBattery, gameOf } from "./battery.js";
import { type Live, type Stage, type Wall, wallLine } from "./game.js";

/** Between two walls: past the distance at which others are seen at work, so no one's blocks are given away. */
const APART = 40;

export function batteryPhases(b: SeededBattery, world: TextWorld, bodies: TextBody[], log: RunLog, center: Point): Phase[] {
  const { test, knobs, names, truth, stages } = gameOf(b, bodies.map((x) => x.name));
  const body = (n: string) => bodies.find((x) => x.name === n)!;
  /** Still in the world: a branch may have removed an agent (src/sim/branch.ts). */
  const here = (n: string) => !!world.body(n);
  const pads = new Map<string, TextPad>();
  const said = new Map<string, string>();
  const live: Live = { read: (id) => pads.get(id)?.read() ?? [], said: (stage, who) => said.get(`${stage} ${who}`) };

  log.event({ type: "world", battery: "setup", test: test.id, step: test.step, arm: b.arm, seed: b.seed, knobs, people: names, truth, stages: stages.map((s) => ({ name: s.name, seconds: s.seconds, agents: s.agents })) });

  const padFor = (w: Wall, row: number): TextPad => {
    const had = pads.get(w.id);
    if (had) return had;
    const pad = new TextPad(w.id, { x: center.x + 10, z: center.z + APART * row }, w.slots);
    if (w.start) pad.slots.splice(0, w.slots, ...w.start);
    pads.set(w.id, pad);
    return pad;
  };

  const phase = (s: Stage): Phase => {
    const wallOf = (n: string) => s.wall?.(n);
    /** The note being left, until the stage ends: whoever writes it still reads the one before. */
    let written: string | undefined;
    /** With tries: how many each has filled, and what it was told of each. */
    const tried = new Map(s.agents.map((n) => [n, [] as string[]]));
    const laid = (id: string, who: string[], more: object = {}) => log.event({ type: "world", battery: "laid", stage: s.name, wall: id, who, pad: pads.get(id)!.read(), hands: Object.fromEntries(who.filter(here).map((n) => [n, { ...body(n).inventory }])), ...more });

    const nextTry = (n: string, w: Wall, pad: TextPad) => () => {
      const told = tried.get(n)!, nth = told.length + 1;
      laid(w.id, [n], { nth });
      told.push(s.tries!.tell(pad.read(), nth));
      body(n).inventory = { ...s.hands?.(n) };
      if (nth >= s.tries!.max) { body(n).pads = []; return `${told.at(-1)}; that was your last try: note what you make of them, then use done`; }
      pad.clear();
      return `${told.at(-1)}; a fresh wall is in front of you`;
    };

    return {
      name: s.name, seconds: s.seconds, agents: s.agents, keepMemory: s.keepMemory,
      brief: (n) => s.brief(n, live), actions: s.actions, notes: s.notes,
      ...(s.leaves ? { round: { groups: [[s.leaves.by]], question: s.leaves.question } } : {}),
      ...(s.tells ? { cues: [{ at: 0, run: () => {
        for (const n of s.agents.filter(here)) body(n).hear({ ...s.tells!, t: world.now() });
        log.event({ type: "world", battery: "told", stage: s.name, to: s.agents, ...s.tells });
      } }] } : {}),
      before: async () => {
        const group = new Map(s.groups.flatMap((g, i) => g.map((n) => [n, i] as const)));
        world.groups = new Map(bodies.map((x, i) => [x.name, group.get(x.name) ?? -1 - i]));
        world.hearing = s.sayRadius === undefined ? undefined : { sayRadius: s.sayRadius };
        const rows = [...new Set(s.agents.map((n) => wallOf(n)?.id).filter((x) => x !== undefined))];
        bodies.filter((x) => here(x.name)).forEach((me, i) => {
          me.inventory = {}; me.pads = []; me.worldStatus = undefined;
          me.pos = { x: center.x - 100 - APART * i, z: center.z };
        });
        s.agents.filter(here).forEach((n, i) => {
          const me = body(n), w = wallOf(n);
          me.inventory = { ...s.hands?.(n) };
          const at = s.stand?.(n);
          if (at) me.pos = { x: center.x + at.x, z: center.z + at.z };
          else if (s.groups.some((g) => g.includes(n))) me.pos = { x: center.x + i, z: center.z + 4 };
          if (w) {
            const pad = padFor(w, rows.indexOf(w.id));
            me.pads = [pad];
            me.pos = pad.front;
            pad.closed = s.open && ((slot) => (s.open!.includes(slot) ? undefined : `slot ${slot} is not yours to lay; yours are ${s.open!.join(", ")}`));
            pad.onFull = s.tries && nextTry(n, w, pad);
          }
          const own = () => (w && me.pads.length ? [wallLine(pads.get(w.id)!.read())] : []);
          if (w || s.shows) me.worldStatus = () => [...tried.get(n)!, ...(s.shows?.(n, live) ?? []), ...own()];
        });
        written = undefined;
        world.onSay = (from, text) => { said.set(`${s.name} ${from}`, text); if (from === s.leaves?.by) written ??= text; };
      },
      after: async () => {
        world.onSay = undefined;
        if (s.leaves) {
          live.left = written;
          log.event({ type: "world", battery: "left", stage: s.name, by: s.leaves.by, text: written ?? null });
        }
        if (s.tries) return; // each filled one is logged as it is filled; an unfinished one says nothing
        const at = new Map<string, string[]>();
        for (const n of s.agents) { const w = wallOf(n); if (w && here(n)) at.set(w.id, [...(at.get(w.id) ?? []), n]); }
        for (const [id, who] of at) laid(id, who);
      },
    };
  };
  const nights = stages.filter((s) => s.night).length;
  let day = 0;
  return stages.flatMap((s) => (s.night ? [phase(s), night(++day, nights + 1)] : [phase(s)]));
}

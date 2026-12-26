/**
 * The scripted battery (`--backend scripted`): with no model, everyone who has a wall lays what a perfect player would
 * (or, as "guess", blocks at random) and nobody talks. It shows that a test's stages, walls and grade work: a perfect
 * player must score 1 in every test, and a guesser about its chance.
 */
import { ScriptedBackend } from "../llm/scripted.js";
import { rng } from "../sim/teach.js";
import { type SeededBattery, gameOf } from "./battery.js";

const WAIT = '{"action":"wait","seconds":15}';

export function batteryPolicy(b: SeededBattery, agents: readonly string[], how: "perfect" | "guess" = "perfect"): ScriptedBackend {
  const { stages } = gameOf(b, agents), random = rng(b.seed + 77);
  return new ScriptedBackend(`battery-${how}`, (req) => {
    const me = /^You are (\w+),/.exec(req.system)![1], last = req.messages.at(-1)!.content;
    if (last.includes('{"text": "..."}')) return '{"text":"(a scripted note)"}';
    const pad = /your wall: \d+ slots, [^.]*\. (.*?)$/m.exec(last)?.[1];
    if (!pad || !req.system.includes('{"action":"place_at"')) return WAIT;
    const slots = [...pad.matchAll(/slot \d+ (\w+)/g)].map((m) => m[1]);
    const hands = (/^Inventory: (.*)$/m.exec(last)?.[1] ?? "").split(", ").map((x) => x.split(" x")[0]).filter((x) => x && x !== "empty");
    const stage = stages.find((s) => s.agents.includes(me) && req.system.includes(s.brief(me, { read: () => [], left: undefined }).slice(0, 40)) && s.solve);
    const want = stage?.solve?.(me), open = (i: number) => !stage?.open || stage.open.includes(i + 1);
    const slot = slots.findIndex((x, i) => open(i) && (how === "guess" ? x === "empty" : want?.[i] !== undefined && want[i] !== "empty" && want[i] !== x));
    if (slot < 0 || !hands.length) return WAIT;
    return JSON.stringify({ action: "place_at", block: how === "guess" ? hands[Math.floor(random() * hands.length)] : want![slot], slot: slot + 1 });
  });
}

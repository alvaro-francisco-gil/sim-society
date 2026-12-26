/** A test of the battery (docs/battery.md) graded from the log alone: its walls, its truth and what was said. Not the judge. */
import { testOf } from "../battery/battery.js";
import type { Arm, Grade, Knobs, Laid, Said, Step } from "../battery/game.js";
import type { RunEvent } from "../sim/log.js";

export interface BatteryAnalysis extends Grade {
  test: string; step: Step; arm: Arm; seed: number; knobs: Knobs; people: number;
  /** What was said and whispered in the whole test. */
  messages: number; letters: number;
}

export function analyzeBattery(events: RunEvent[]): BatteryAnalysis | undefined {
  const setup = events.find((e) => e.type === "world" && e.battery === "setup");
  if (!setup) return undefined;
  const laid = events.filter((e) => e.type === "world" && e.battery === "laid") as unknown as Laid[];
  const said: Said[] = [];
  let stage = "";
  for (const e of events) {
    if (e.type === "phase") stage = String(e.name);
    const a = e.type === "action" ? (e.action as { action: string; text?: string }) : undefined;
    if (a && (a.action === "say" || a.action === "whisper")) said.push({ stage, from: String(e.agent), text: a.text! });
  }
  const { test, step, arm, seed, knobs, people } = setup as unknown as { test: string; step: Step; arm: Arm; seed: number; knobs: Knobs; people: string[] };
  return { test, step, arm, seed, knobs, people: people.length, ...testOf(test).grade(setup.truth, laid, said), messages: said.length, letters: said.reduce((n, m) => n + m.text.length, 0) };
}

export const batteryLine = (b: BatteryAnalysis): string =>
  `${b.test} (${b.step}, ${b.arm}): score ${b.score}, chance ${b.chance}${b.curve ? `, in order ${b.curve.join(" ")}` : ""}; ${Object.entries(b.parts).map(([k, v]) => `${k} ${v}`).join(", ")}; ${b.messages} messages`;

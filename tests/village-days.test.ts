import { describe, expect, it } from "vitest";
import { daysLines, daysLived, settledSince } from "../src/sim/village-days.js";

const say = (text: string) => ({ type: "action", agent: "Vera", action: { action: "say", text } });
const holds = (...items: string[]) => ({ type: "observation", agent: "Vera", observation: { inventory: Object.fromEntries(items.map((i) => [i, 1])) } });
const chapter = (day: number, ...events: unknown[]) => ({ from: day, to: day, events });

describe("what each day of a village brought", () => {
  const first = chapter(1, holds("bread"), say("Marc, bread belongs here"), { type: "action", agent: "Marc", action: { action: "wait" } });
  const same = (day: number) => chapter(day, holds("bread"), say("bread belongs here"));
  it("counts only what was not there before, and no names", () => {
    const [a, b] = daysLived([first, chapter(2, holds("bread", "stick"), say("bread belongs there"))], ["Vera", "Marc"]);
    expect(a).toMatchObject({ people: 2, turns: 2, said: 0.5, firsts: ["bread"], newWords: 1 });
    expect(b.firsts).toEqual(["stick"]);
    expect(b.newWords).toBeCloseTo(1 / 3);
  });
  it("has settled after two days alike, until something new comes", () => {
    const names = ["Marc"], since = (...days: ReturnType<typeof chapter>[]) => settledSince(daysLived(days, names));
    expect(since()).toBeUndefined();
    expect(since(first, same(2))).toBeUndefined();
    expect(since(first, same(2), same(3))).toBe(2);
    expect(since(first, same(2), same(3), chapter(4, holds("stick", "torch")))).toBeUndefined();
    const starving = chapter(3, ...same(3).events, { type: "observation", agent: "Vera", observation: { inventory: {}, food: 2 } });
    expect(since(first, same(2), starving)).toBeUndefined(); // the same words on empty stomachs are not the same life
    expect(daysLines(daysLived([first, same(2), same(3)], names)).at(-1)).toContain("since day 2");
  });
});

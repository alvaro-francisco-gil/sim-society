import { describe, expect, it } from "vitest";
import { type Answer, answersOf, echo, echoLines } from "../src/analysis/echo.js";
import type { RunEvent } from "../src/sim/log.js";
import { rng } from "../src/sim/teach.js";

const WORDS = "the a we you i but and so if because in on to with not all just now then here still only".split(" "), PEOPLE = ["Ana", "Bruno", "Carla", "Dario", "Elena", "Fidel"];
/** People with a way of speaking each. An answer takes over each small word it heard with the chance `echoed` gives for whom it answers. */
function talk(seed: number, echoed: (to: string) => number, answers = 200, days = 5): Answer[] {
  const r = rng(seed), ways = new Map(PEOPLE.map((p) => [p, WORDS.map(() => 0.1 + 0.5 * r())])), pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
  const speak = (who: string) => WORDS.filter((_, i) => r() < ways.get(who)![i]);
  return Array.from({ length: answers }, (_, i) => {
    const by = pick(PEOPLE), to = pick(PEOPLE.filter((p) => p !== by)), heard = speak(to);
    return { day: `day-${i % days}`, by, to, heard: heard.join(" bread "), said: [...new Set([...speak(by), ...heard.filter(() => r() < echoed(to))])].join(" wood ") };
  });
}

const observed = (agent: string, ...chat: [string, string][]): RunEvent => ({ t: 0, type: "observation", agent, observation: { chat: chat.map(([from, text]) => ({ from, text, t: 0 })) } }) as unknown as RunEvent;
const acted = (agent: string, action: object, ok = true): RunEvent[] => [{ t: 0, type: "action", agent, action }, { t: 0, type: "result", agent, ok }] as unknown as RunEvent[];

describe("who is echoed", () => {
  it("reads as an answer what is said on the turn in which another was heard, to the last of them", () => {
    const events = [
      observed("Ana", ["Bruno", "come here"], ["Carla", "the bread is gone"], ["World", "It is night"]), ...acted("Ana", { action: "say", text: "the wood too" }),
      observed("Ana"), ...acted("Ana", { action: "say", text: "nobody spoke to me" }),
      observed("Ana", ["Bruno", "hello"]), ...acted("Ana", { action: "say", text: "refused" }, false),
      observed("Ana", ["Bruno", "hello"]), ...acted("Ana", { action: "wait" }),
    ];
    expect(answersOf([{ runId: "r", events }])).toEqual([{ day: "r", by: "Ana", to: "Carla", heard: "the bread is gone", said: "the wood too" }]);
  });

  it("refuses runs with real people in them", () => {
    expect(() => answersOf([{ runId: "r", events: [{ t: 0, type: "join", agent: "Ana", human: true } as unknown as RunEvent] }])).toThrow(/real people/);
  });

  it("does not take quoting for echoing", () => {
    const of = (said: string) => echo([{ day: "d", by: "Ana", to: "Bruno", heard: "we go to the wood now", said }, { day: "d", by: "Ana", to: "Carla", heard: "hello", said: "hello" }], 10)!.echo;
    expect(of("yes: we go to the wood now")).toBe(0);
    expect(of("we eat now")).toBeGreaterThan(0);
  });

  it("finds echoing where there is some, and whom it leans to", () => {
    const share = (echoed: (to: string) => number, f: (e: NonNullable<ReturnType<typeof echo>>) => boolean) => Array.from({ length: 20 }, (_, s) => echo(talk(s + 1, echoed), 200)!).filter(f).length / 20;
    expect(share(() => 0.3, (e) => e.p < 0.05)).toBeGreaterThan(0.9);
    expect(share(() => 0, (e) => e.p < 0.05)).toBeLessThan(0.2);
    expect(share((to) => (to === "Ana" ? 0.5 : 0.1), (e) => e.to[0].name === "Ana" && e.to[0].p < 0.05)).toBeGreaterThan(0.8);
  });

  it("says so where nobody answered", () => {
    expect(echoLines([{ id: "v", answers: [] }])).toEqual(["v: nobody answered twice"]);
  });
});

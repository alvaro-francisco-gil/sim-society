import { describe, expect, it } from "vitest";
import { analyzeAttention } from "../src/analysis/attention.js";
import { angleTo, lookVector, yawToward } from "../src/analysis/look.js";
import { analyzeRhythm, burstiness, contentWords, jaccard } from "../src/analysis/rhythm.js";
import type { RunEvent } from "../src/sim/log.js";
import { VirtualClock } from "../src/sim/clock.js";
import { TextPad, TextWorld } from "../src/world/text/world.js";

const obs = (t: number, agent: string, x: number, z: number, look?: { yaw: number; pitch: number }): RunEvent => ({
  t, agent, type: "observation",
  observation: { t, position: { x, y: 65, z }, health: 20, food: 20, timeOfDay: 6000, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [], ...(look ? { look } : {}) },
});
const act = (t: number, agent: string, action: Record<string, unknown>): RunEvent => ({ t, agent, type: "action", action });
const ok = (t: number, agent: string): RunEvent => ({ t, agent, type: "result", ok: true, message: "ok" });
const join = (agent: string): RunEvent => ({ t: 0, agent, type: "join" });
const facing = (from: { x: number; z: number }, to: { x: number; z: number }) => ({ yaw: yawToward(to.x - from.x, to.z - from.z), pitch: 0 });

describe("looks", () => {
  it("follow mineflayer's convention: yaw 0 faces -z, and yawToward points at the target", () => {
    const v = lookVector({ yaw: 0, pitch: 0 });
    expect(v.z).toBeCloseTo(-1);
    expect(angleTo(facing({ x: 0, z: 0 }, { x: 3, z: 4 }), 3, 4)).toBeCloseTo(0);
    expect(angleTo(facing({ x: 0, z: 0 }, { x: 3, z: 4 }), -3, -4)).toBeCloseTo(180);
  });
});

describe("attention", () => {
  const A = { x: 0, z: 0 }, B = { x: 4, z: 0 }, C = { x: 0, z: 10 };
  it("finds who looks at whom, and mutual gaze when two face each other", () => {
    const ev = [join("Ana"), join("Bo"), join("Cy"),
      obs(0, "Bo", B.x, B.z, facing(B, A)), obs(0, "Cy", C.x, C.z, facing(C, { x: 0, z: 20 })),
      obs(100, "Ana", A.x, A.z, facing(A, B)),   // Ana looks at Bo, who looks at Ana
      obs(200, "Ana", A.x, A.z, facing(A, C)),   // Ana turns to Cy, who looks away
    ];
    const a = analyzeAttention(ev);
    expect(a.gaze["Ana>Bo"]).toBe(0.5);
    expect(a.gaze["Ana>Cy"]).toBe(0.5);
    expect(a.gaze["Bo>Ana"]).toBeUndefined(); // Ana's position was unknown at Bo's look
    expect(a.mutualGaze["Ana|Bo"]).toBe(1);
    expect(a.mutualGaze["Ana|Cy"]).toBeUndefined();
    expect(a.lookSamples).toBe(4);
  });

  it("finds joint attention: two agents working on the same pad, or turning to the same third agent", () => {
    const ev = [join("Ana"), join("Bo"), join("Cy"),
      obs(0, "Ana", 10, 2), obs(0, "Bo", 11, 2),
      act(1000, "Ana", { action: "place_at", block: "white_wool", slot: 1 }),
      act(3000, "Bo", { action: "place_at", block: "red_wool", slot: 2 }),
      act(4000, "Ana", { action: "whisper", player: "Cy", text: "hi" }),
      act(6000, "Bo", { action: "go_to_player", player: "Cy" }),
      act(30_000, "Ana", { action: "go_to_player", player: "Cy" }), // too late to be joint with Bo's
    ];
    const a = analyzeAttention(ev);
    expect(a.jointAttention["Ana|Bo"]).toBe(2);
    expect(a.jointTargets).toEqual({ pad: 1, "an agent": 1 });
    expect(a.addressed["Ana>Cy"]).toBe(2);
    expect(a.addressed["Bo>Cy"]).toBe(1);
  });
});

describe("rhythm", () => {
  const say = (t: number, agent: string, text: string) => [act(t, agent, { action: "say", text }), ok(t + 1, agent)];
  it("counts turns, who follows whom, reply latency and the echo of words", () => {
    const ev = [
      ...say(0, "Ana", "the pattern starts with red wool"),
      ...say(2000, "Bo", "red wool first, then blue wool?"),
      ...say(5000, "Ana", "yes red then blue, ending white"),
      ...say(60_000, "Bo", "lunch somewhere quiet"),
      ...say(61_000, "Bo", "anyone hungry today"),
    ];
    const r = analyzeRhythm(ev);
    expect(r.messages).toBe(5);
    expect(r.follows).toEqual({ "Ana>Bo": 1, "Bo>Ana": 1 }); // the 55 s gap is no reply; Bo after Bo is no turn
    expect(r.turnTaking).toBe(0.75);
    expect(r.medianReplyMs).toBe(2000);
    expect(r.speakers.Ana).toMatchObject({ messages: 2, share: 0.4 });
    expect(r.lexicalAlignment!.excess).toBeGreaterThan(0); // replies share "red", "wool", "blue"; distant messages do not
  });

  it("burstiness: regular gaps give -1, and too few gaps give nothing", () => {
    expect(burstiness([0, 10, 20, 30])).toBe(-1);
    expect(burstiness([0, 10])).toBeUndefined();
    expect(burstiness([0, 1, 2, 100, 101, 102, 500])!).toBeGreaterThan(0);
  });

  it("compares content words, not filler", () => {
    expect([...contentWords("Yes, the RED wool and you")]).toEqual(["red", "wool"]);
    expect(jaccard(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
  });
});

describe("the text twin's facing", () => {
  it("turns an agent to whom it speaks to and to the slot it fills", async () => {
    const clock = new VirtualClock(0, 0), w = new TextWorld(clock, 0);
    const ana = w.addBody("Ana", { x: 0, z: 0 }), bo = w.addBody("Bo", { x: 4, z: 0 });
    expect(ana.observe().look).toEqual({ yaw: 0, pitch: 0 }); // facing north before any action
    clock.enter();
    await ana.execute({ action: "say", text: "hello Bo" }, 10_000);
    expect(angleTo(ana.observe().look!, bo.pos.x - ana.pos.x, bo.pos.z - ana.pos.z)).toBeCloseTo(0);
    const pad = new TextPad("p", { x: 0, z: 5 }, 3);
    ana.pads = [pad];
    ana.pos = pad.standFor(1);
    ana.give("white_wool", 1);
    await ana.execute({ action: "place_at", block: "white_wool", slot: 1 }, 10_000);
    clock.leave();
    const l = ana.observe().look!;
    expect(angleTo(l, 0 - ana.pos.x, 5 - ana.pos.z)).toBeCloseTo(0);
  });
});

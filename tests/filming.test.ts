import { describe, expect, it } from "vitest";
import { type Subject, aim, behind, inPicture, shows, stand } from "../src/filming/camera.js";
import { pages, take } from "../src/filming/cues.js";
import { cut, graph, retime } from "../src/filming/edit.js";
import { subtitles } from "../src/filming/subtitles.js";
import type { RunEvent } from "../src/sim/log.js";

const at = (x: number) => ({ x, y: 65, z: 0 });
const seen = (t: number, step: number, x: number) => ({ t, type: "observation", agent: "Ana", step, observation: { position: at(x) } });
const does = (t: number, step: number, action: object) => ({ t, type: "action", agent: "Ana", step, action });
const ends = (t: number, step: number, ok = true) => ({ t, type: "result", agent: "Ana", step, ok, message: "" });

describe("a take", () => {
  const log = [seen(0, 1, 0), does(100, 1, { action: "wait" }), ends(900, 1), seen(900, 2, 5), does(1000, 2, { action: "go_to_player", player: "Bruno" }), ends(3000, 2), seen(3000, 3, 9),
    does(3100, 3, { action: "whisper", player: "Bruno", text: "wood?" }), ends(4000, 3), seen(4000, 4, 9), does(4100, 4, { action: "say", text: "not now" }), ends(4200, 4, false), seen(4200, 5, 9),
    does(4300, 5, { action: "give", player: "Bruno", item: "oak_log", count: 2 }), ends(6000, 5), seen(6000, 6, 12)] as unknown as RunEvent[];
  it("starts where the log has them and does what it says they did, in order", () => {
    expect(take(log, 950, 9000)).toEqual({ start: { Ana: at(5) }, cues: [
      { kind: "walk", agent: "Ana", from: 1000, until: 3000, spot: at(9), near: "Bruno" },
      { kind: "speak", agent: "Ana", from: 3100, until: 4000, text: "wood?", to: "Bruno" },
      { kind: "walk", agent: "Ana", from: 4300, until: 6000, spot: at(12), near: "Bruno" },
      { kind: "give", agent: "Ana", from: 4300, until: 6000, item: "oak_log", count: 2, to: "Bruno" },
    ] });
  });
  it("leaves out speech that was refused, and what began outside the stretch", () => {
    expect(take(log, 4050, 4250).cues).toEqual([]);
  });
  it("cuts speech into bubbles and keeps every word", () => {
    const text = `One two. ${"word ".repeat(60).trim()}. Last one?`, cut = pages(text, 50);
    expect(cut.join(" ")).toBe(text);
    expect(cut.every((p) => p.length <= 50)).toBe(true);
  });
});

describe("the camera", () => {
  const ana: Subject = { name: "Ana", eye: { x: 0.5, y: 66.6, z: 0.5 }, yaw: 0 }, open = { solid: () => false };
  it("looks where it is told: south is yaw 0, up is negative", () => {
    expect(aim(at(0), { x: 0, y: 65, z: 5 }).yaw).toBeCloseTo(0);
    expect(aim(at(0), { x: 5, y: 65, z: 0 }).yaw).toBeCloseTo(-90);
    expect(aim(at(0), { x: 0, y: 70, z: 5 }).pitch).toBeCloseTo(-45);
  });
  it("stands before a face in the open, and on the near side of a wall", () => {
    expect(stand(open, [ana], [])!.z).toBeGreaterThan(3);
    expect(stand({ solid: (_x, _y, z) => z === 2 }, [ana], [])!.z).toBeLessThan(2);
    expect(stand({ solid: () => true }, [ana], [])).toBeUndefined();
  });
  it("does not look through people", () => {
    const from = { x: 0.5, y: 66.6, z: 6.5 };
    expect(shows(open, from, ana)).toBe(1);
    expect(shows(open, from, ana, [{ ...ana, name: "Hugo", eye: { x: 0.5, y: 66.6, z: 3 } }])).toBeLessThan(0.5);
  });
  it("knows who is in its picture", () => {
    const from = { x: 0.5, y: 66.6, z: 6.5 };
    expect(inPicture(open, from, ana.eye, ana)).toBe(true);
    expect(inPicture(open, from, { x: 9, y: 66.6, z: 6.5 }, ana)).toBe(false);
    expect(inPicture({ solid: (_x, _y, z) => z === 3 }, from, ana.eye, ana)).toBe(false);
  });
  it("follows along the way walked", () => {
    expect(behind([at(0), at(3), at(6)], 4)).toEqual(at(2));
    expect(behind([at(0), at(1)], 4)).toBeUndefined();
  });
});

describe("the edit", () => {
  const parts = cut(40_000, [{ from: 5000, until: 25_000 }, { from: 30_000, until: 34_000 }], [{ from: 27_000, until: 27_700 }]);
  it("runs the middle of a long walk fast, leaves a short one, and drops the camera's blinks", () => {
    expect(parts).toEqual([{ from: 0, until: 9000, speed: 1 }, { from: 9000, until: 22_500, speed: 6 }, { from: 22_500, until: 27_000, speed: 1 }, { from: 27_700, until: 40_000, speed: 1 }]);
  });
  it("keeps words on the moment they were said", () => {
    expect(retime(parts, [{ from: 1000, until: 2000, agent: "Ana", text: "" }, { from: 28_700, until: 30_700, agent: "Ana", text: "" }])).toMatchObject([{ from: 1000, until: 2000 }, { from: 16_750, until: 18_750 }]);
  });
  it("has one piece in the graph per part", () => { expect(graph(parts).match(/trim=/g)).toHaveLength(4); });
});

it("subtitles name who speaks to whom, and take no commands from what an agent said", () => {
  const ass = subtitles([{ from: 1500, until: 3000, agent: "Ana", to: "Carla", text: "{\\b1}2 more\nlogs" }], "Acted out");
  expect(ass).toContain("Dialogue: 0,0:00:01.50,0:00:03.00,Said,,0,0,0,,{\\b1}Ana to Carla:{\\b0} b12 more logs");
});

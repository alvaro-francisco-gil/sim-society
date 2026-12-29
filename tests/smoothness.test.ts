import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RunLog } from "../src/sim/log.js";
import { memoryWait, parseTicks, smoothnessWords, watchSmoothness } from "../src/sim/smoothness.js";

const TICKS = "Server tick times (avg/min/max) from last 5s, 10s, 1m:\n◴ §a1.2/§a0.5/§a4.0, 2.5/0.4/61.3, 3.0/0.1/70.9";
const at = (ms: number, queuedBytes = 0) => ({ player: ".Ana", ms, queuedBytes, resent: 0, timeouts: 0 });

describe("how smooth the game is for a Switch", () => {
  it("reads the last ten seconds of Paper's ticks", () => {
    expect(parseTicks(TICKS)).toEqual({ average: 2.5, worst: 61.3 });
    expect(parseTicks("Unknown command")).toBeUndefined();
  });

  it("tells the way to the Switch apart from the server", () => {
    expect(smoothnessWords([{ connections: [at(280)], tickMs: { average: 2, worst: 9 } }, { connections: [at(290, 2048)], tickMs: { average: 3, worst: 60 } }, { connections: [at(900)] }])).toEqual([
      ".Ana: 290 ms there and back as a rule, 900 at worst; up to 2 KiB waiting to be sent; 0 timeouts",
      "the server: 3 ms a tick as a rule, 60 at worst (it keeps up below 50)",
    ]);
    expect(smoothnessWords([])).toEqual([]);
    expect(smoothnessWords([{ connections: [], tickMs: { average: 45, worst: 8891.6 } }, { connections: [], tickMs: { average: 1, worst: 3 } }])[0]).toMatch(/froze once, for up to 8\.9 s/);
  });

  it("says when this PC ran short of memory", () => {
    expect(memoryWait(() => "some avg10=93.10 avg60=38.72 avg300=9.00 total=1\nfull avg10=31.78 avg60=1 avg300=1 total=1\n")).toBe(93.1);
    expect(memoryWait(() => { throw new Error("no such file"); })).toBeUndefined();
    expect(smoothnessWords([{ connections: [], shortOfMemory: 93.1 }])).toEqual([expect.stringMatching(/ran short of memory: up to 93%/)]);
    expect(smoothnessWords([{ connections: [], shortOfMemory: 2 }])).toEqual([]);
  });

  it("logs each look, and one that fails does not end the game", async () => {
    const dir = mkdtempSync(join(tmpdir(), "smooth-")), log = new RunLog(dir, Date.now());
    let tick = () => {}, fail = false, stopped = false;
    const end = watchSmoothness({
      connections: async () => { if (fail) throw new Error("no gateway"); return [at(12)]; },
      rcon: () => TICKS, log, every: (_, f) => { tick = f; return () => { stopped = true; }; },
    });
    tick(); await new Promise((r) => setTimeout(r, 5));
    fail = true; tick(); await new Promise((r) => setTimeout(r, 5));
    expect(end()[0]).toContain(".Ana: 12 ms");
    expect(stopped).toBe(true);
    const events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(events.map((e) => e.type)).toEqual(["smoothness", "error"]);
  });
});

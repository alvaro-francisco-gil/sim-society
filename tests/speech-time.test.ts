import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { runBranches } from "../src/sim/branch-run.js";
import type { RunEvent } from "../src/sim/log.js";
import { SPEECH_CHARS_PER_SECOND, SPEECH_MIN_MS, Scenario, recordedScenario, speakingMs } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const talkers = ["Ana", "Bruno", "Carla", "Dario"];
const LONG = "x".repeat(150);
const talk = (speechCharsPerSecond?: number | null) => Scenario.parse({
  id: "talk", description: "Four agents who only talk.", world: "A field.",
  agents: talkers.map((name) => ({ name, description: "" })),
  actions: ["say", "whisper", "wait"], budget: { seconds: 600, stepsPerAgent: 1400 },
  ...(speechCharsPerSecond === undefined ? {} : { speechCharsPerSecond }),
});
/** Ana says a 150-character line, Bruno whispers "hi" to Ana, the rest say a 60-character line, forever. */
const chatty = () => new ScriptedBackend("chatty", (req: CompletionRequest) => {
  const me = /You are (\w+),/.exec(req.system)![1];
  if (me === "Ana") return JSON.stringify({ action: "say", text: LONG });
  if (me === "Bruno") return JSON.stringify({ action: "whisper", player: "Ana", text: "hi" });
  return JSON.stringify({ action: "say", text: `${me} has something to say, at a usual length.`.padEnd(60, ".") });
});
const run = (s: Scenario, runsDir = mkdtempSync(join(tmpdir(), "sim-speech-"))) =>
  runInText({ scenario: s, scenarioSha256: "test", backend: chatty(), label: "talk", seed: 0, runsDir });
const events = (dir: string) => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);
const steps = (dir: string, who: string) => events(dir).filter((e) => e.type === "observation" && e.agent === who).map((e) => e.t);

describe("speaking takes time", () => {
  it("defaults to 15 characters a second, at least a second, and an old run's scenario speaks in no time", () => {
    expect(talk().speechCharsPerSecond).toBe(SPEECH_CHARS_PER_SECOND);
    expect(speakingMs(LONG, 15)).toBe(10_000);
    expect(speakingMs("hi", 15)).toBe(SPEECH_MIN_MS);
    const { speechCharsPerSecond: _, ...old } = talk();
    expect(recordedScenario(old).speechCharsPerSecond).toBeNull();
    expect(recordedScenario(talk(20)).speechCharsPerSecond).toBe(20);
  });

  it("holds the speaker for the message's length: a long say 10 s, a short whisper the minimum", async () => {
    const p = await run(talk());
    const ana = steps(p.dir, "Ana"), bruno = steps(p.dir, "Bruno");
    // A scripted policy's calls cost nothing, so a step lasts its speaking time.
    expect(ana[1] - ana[0]).toBe(10_000);
    expect(bruno[1] - bruno[0]).toBe(SPEECH_MIN_MS);
    expect(JSON.parse(readFileSync(join(p.dir, "manifest.json"), "utf8")).scenario.speechCharsPerSecond).toBe(15);
  });

  it("paces talkers: far fewer steps in the same budget, and nothing they say is refused", async () => {
    const paced = await run(talk()), free = await run(talk(null));
    const total = (r: typeof paced) => r.summaries.reduce((n, a) => n + a.steps, 0);
    // Free, every talker spends its 1,400 steps; paced, Ana says 60 lines in 600 s (one every 10 s).
    expect(total(free)).toBe(4 * 1400);
    expect(paced.summaries.find((a) => a.name === "Ana")!.steps).toBe(60);
    expect(total(paced)).toBeLessThan(total(free) / 4);
    expect(paced.summaries.every((a) => a.failedActions === 0)).toBe(true);
  });

  it("a run recorded before speaking time branches without diverging", async () => {
    const runsDir = mkdtempSync(join(tmpdir(), "sim-speech-"));
    const p = await run({ ...talk(null), budget: { seconds: 60, stepsPerAgent: 200 } }, runsDir);
    const mPath = join(p.dir, "manifest.json"), m = JSON.parse(readFileSync(mPath, "utf8"));
    delete m.scenario.speechCharsPerSecond;
    writeFileSync(mPath, JSON.stringify(m));
    const [b] = await runBranches({ parentDir: p.dir, atSeconds: 30, change: { remove: [], say: [], set: [] }, backend: chatty(), runsDir });
    expect(b.divergences ?? []).toEqual([]);
    const lived = (dir: string) => events(dir).filter((e) => e.type === "observation" || e.type === "action").map((e) => [e.t, e.agent, e.type]);
    expect(lived(b.dir)).toEqual(lived(p.dir));
  });
});

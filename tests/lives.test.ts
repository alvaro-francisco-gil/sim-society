import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { runBranches } from "../src/sim/branch-run.js";
import { Lives, RunLives, type LifeFile, type LifeStart, type LifeState, readLives, stateSha } from "../src/sim/lives.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";

const base = {
  id: "lives-test", description: "Two agents who each write one line per run.", world: "A quiet village.",
  agents: [{ name: "Ana", description: "", notes: ["born knowing this"] }, { name: "Bob", description: "" }],
  actions: ["note", "wait"], budget: { seconds: 20, stepsPerAgent: 3 },
};
const scenario = (lives: Record<string, unknown>) => Scenario.parse({ ...base, lives: { id: "village-1", ...lives } });

/** Each agent writes "line N" once per run, N one more than the notes it already has, then waits. */
function writer() {
  const wrote = new Set<string>();
  return new ScriptedBackend("writer", (req: CompletionRequest) => {
    const me = /You are (\w+),/.exec(req.system)![1];
    if (wrote.has(me)) return '{"action":"wait","seconds":5}';
    wrote.add(me);
    const notes = (req.system.match(/^ {2}- /gm) ?? []).length;
    return JSON.stringify({ action: "note", text: `line ${notes + 1}` });
  });
}

const home = () => { const d = mkdtempSync(join(tmpdir(), "lives-")); return { runsDir: join(d, "runs"), livesDir: join(d, "lives") }; };
const run = (s: Scenario, runsDir: string, seed = 0) => runInText({ scenario: s, scenarioSha256: "x", backend: writer(), label: "t", seed, runsDir });
const json = <T>(p: string) => JSON.parse(readFileSync(p, "utf8")) as T;
const manifestLives = (dir: string) => json<{ lives: { start: string; saves: boolean; agents: Record<string, LifeStart> } }>(join(dir, "manifest.json")).lives;
const checkpointNotes = (dir: string, agent: string) => (json<{ agents: { name: string; notebook?: { notes: string[] } }[] }>(join(dir, "checkpoint.json"))
  .agents.find((a) => a.name === agent)!.notebook!.notes);
const events = (dir: string) => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as RunEvent);

describe("lives across runs", () => {
  it("an agent returns in a later run with its notebook, and its life keeps the runs it lived through", async () => {
    const { runsDir, livesDir } = home();
    const r1 = await run(scenario({}), runsDir);
    const r2 = await run(scenario({}), runsDir);
    const lives = readLives(livesDir, "village-1");
    expect(lives.map((l) => l.agent)).toEqual(["Ana", "Bob"]);
    const ana = lives[0];
    expect(ana.life).toBe("village-1/Ana");
    expect(ana.runs.map((r) => r.runId)).toEqual([r1.runId, r2.runId]);
    expect(ana.runs[0].start).toBeNull();
    expect(ana.runs[1].start).toBe(ana.runs[0].end);
    expect(ana.head).toBe(ana.runs[1].end);
    // Ana was born with a note; each run added one line.
    const end = json<LifeState>(join(livesDir, "village-1", "Ana", "states", `${ana.head}.json`));
    expect(end.notebook!.notes).toEqual(["born knowing this", "line 2", "line 3"]);
    expect(stateSha(end)).toBe(ana.head);
    expect(manifestLives(r1.dir).agents.Ana).toEqual({ life: "village-1/Ana", age: 0, startSha: null });
    expect(manifestLives(r2.dir).agents.Ana).toEqual({ life: "village-1/Ana", age: 1, startSha: ana.runs[0].end });
    const life = events(r2.dir).filter((e) => e.type === "life");
    expect(life.filter((e) => e.kind === "end").map((e) => [e.agent, e.saved])).toEqual([["Ana", true], ["Bob", true]]);
    // At the start, what each life brings, for the replay: Ana's two notes from her birth and her first run.
    expect(life.find((e) => e.kind === "start" && e.agent === "Ana")).toMatchObject({ life: "village-1/Ana", age: 1, startSha: ana.runs[0].end, brings: { notes: 2, memories: 0, insights: 0, skills: [] } });
  });

  it("a fresh life is the control: it starts empty, as at birth, and is never saved", async () => {
    const { runsDir, livesDir } = home();
    await run(scenario({}), runsDir);
    const before = readFileSync(join(livesDir, "village-1", "Bob", "life.json"), "utf8");
    const f = await runInText({ scenario: scenario({ start: "fresh" }), scenarioSha256: "x", backend: writer(), label: "t", seed: 0, runsDir, checkpointAtMs: 10_000 });
    expect(checkpointNotes(f.dir, "Bob")).toEqual(["line 1"]);
    expect(checkpointNotes(f.dir, "Ana")).toEqual(["born knowing this", "line 2"]);
    expect(manifestLives(f.dir)).toMatchObject({ start: "fresh", saves: false, agents: { Bob: { age: 0, startSha: null } } });
    expect(readFileSync(join(livesDir, "village-1", "Bob", "life.json"), "utf8")).toBe(before);
  });

  it("a run id as the start reruns from the state each life had when that run started", async () => {
    const { runsDir, livesDir } = home();
    await run(scenario({}), runsDir);
    const r2 = await run(scenario({}), runsDir);
    await run(scenario({}), runsDir);
    const again = await runInText({ scenario: scenario({ start: r2.runId }), scenarioSha256: "x", backend: writer(), label: "t", seed: 0, runsDir, checkpointAtMs: 10_000 });
    expect(manifestLives(again.dir).agents).toEqual(manifestLives(r2.dir).agents);
    expect(checkpointNotes(again.dir, "Bob")).toEqual(["line 1", "line 2"]);
    const bob = json<LifeFile>(join(livesDir, "village-1", "Bob", "life.json"));
    expect(bob.runs).toHaveLength(3);
    expect(bob.runs[1].end).toBe(stateSha({ notebook: { notes: ["line 1", "line 2"], lost: 0 } }));
  });

  it("only the named agents have lives, and never a person", async () => {
    const { runsDir, livesDir } = home();
    const r = await run(scenario({ agents: ["Bob"] }), runsDir);
    expect(Object.keys(manifestLives(r.dir).agents)).toEqual(["Bob"]);
    expect(readLives(livesDir, "village-1").map((l) => l.agent)).toEqual(["Bob"]);
    expect(() => Scenario.parse({ ...base, humans: ["Carla"], lives: { id: "v", agents: ["Carla"] } })).toThrow(/Carla is a person: people never get a life/);
    expect(() => Scenario.parse({ ...base, lives: { id: "v", agents: ["Zed"] } })).toThrow(/Zed is not one of the agents/);
  });

  it("a branch of a run with lives replays it from the parent's start states, exactly, and saves nothing", async () => {
    const { runsDir, livesDir } = home();
    await run(scenario({}), runsDir);
    const parent = await runInText({ scenario: scenario({}), scenarioSha256: "x", backend: writer(), label: "t", seed: 0, runsDir, checkpointAtMs: 8000 });
    const head = json<LifeFile>(join(livesDir, "village-1", "Ana", "life.json")).head;
    const [b] = await runBranches({ parentDir: parent.dir, atSeconds: 8, change: { remove: [], say: [], set: [] }, backend: writer(), runsDir });
    expect(b.divergences).toEqual([]);
    expect(b.checkpointSha256).toBe(parent.checkpointSha256);
    expect(manifestLives(b.dir)).toMatchObject({ start: parent.runId, saves: false, agents: manifestLives(parent.dir).agents });
    expect(json<LifeFile>(join(livesDir, "village-1", "Ana", "life.json")).head).toBe(head);
  });
  it("saved again in the same run, keep the later state as one run lived", () => {
    const { runsDir, livesDir } = home(), lives = new RunLives(Lives.parse({ id: "v" }), ["Ana"], livesDir, runsDir);
    const r = { runId: "r1", scenarioId: "s", setting: "minecraft", startedAt: "a", endedAt: "b" }, state = (n: string): Record<string, LifeState> => ({ Ana: { notebook: { notes: [n], lost: 0 } } });
    lives.save(r, state("one"));
    expect(lives.save(r, state("two"))[0].saved).toBe(true);
    const [ana] = readLives(livesDir, "v");
    expect(ana.runs).toHaveLength(1);
    expect([ana.runs[0].start, ana.head]).toEqual([null, stateSha(state("two").Ana)]);
  });
});

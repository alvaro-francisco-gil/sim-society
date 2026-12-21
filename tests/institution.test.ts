import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Action } from "../src/agent/actions.js";
import type { CompletionRequest } from "../src/llm/backend.js";
import { ScriptedBackend } from "../src/llm/scripted.js";
import { Institution, InstitutionRules } from "../src/sim/institution.js";
import type { RunEvent } from "../src/sim/log.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { runRow } from "../src/sim/runs.js";
import { viewData } from "../src/sim/view.js";

const hall = { name: "hall", x1: 20, z1: 20, x2: 30, z2: 30 };
const rules = (i: object, log: Record<string, unknown>[] = []) => {
  const r = new InstitutionRules(Institution.parse(i), [hall], (e) => { log.push(e); });
  r.presetRoles([{ name: "Tea" }, { name: "Ana" }, { name: "Bob" }]);
  return r;
};
const nowhere = () => undefined;
const say: Action = { action: "say", text: "hello" };
const whisper = (player: string): Action => ({ action: "whisper", player, text: "hi" });

describe("institution rules", () => {
  it("flat speech lets anyone speak to anyone", () => {
    const r = rules({ roles: { assigned: { Tea: "teacher" } } });
    expect(r.check("Ana", say, nowhere)).toBeUndefined();
    expect(r.check("Ana", whisper("Bob"), nowhere)).toBeUndefined();
  });

  it("a hierarchy: only the lead speaks to all; the others whisper to the lead only", () => {
    const r = rules({ roles: { assigned: { Tea: "teacher" }, default: "student" }, speech: "hierarchical" });
    expect(r.check("Tea", say, nowhere)).toBeUndefined();
    expect(r.check("Tea", whisper("Ana"), nowhere)).toBeUndefined();
    expect(r.check("Ana", say, nowhere)).toMatchObject({ rule: "speech" });
    expect(r.check("Ana", whisper("Tea"), nowhere)).toBeUndefined();
    expect(r.check("Ana", whisper("Bob"), nowhere)?.message).toMatch(/a student may not speak to a student now/);
    expect(r.briefFor("Ana")).toMatch(/Your role: student\. Only the teacher speaks to everyone/);
    // Who holds the lead role is named, so a whisper goes to a person, not to the role's name.
    expect(r.briefFor("Ana")).toContain("you may whisper to the teacher (Tea) only.");
    expect(r.check("Ana", whisper("teacher"), nowhere)?.message).toBe("a student may not speak to a student now; teacher did not hear you. You may whisper to the teacher (Tea)");
    expect(r.check("Ana", say, nowhere)?.message).toBe("only the teacher speaks to everyone now; nobody heard you. You may whisper to the teacher (Tea)");
  });

  it("a whitelist names whom each role may address", () => {
    const r = rules({ roles: { assigned: { Tea: "mentor", Ana: "junior" }, default: "senior" },
      speech: { whitelist: { mentor: ["all"], junior: ["mentor"], senior: ["junior", "mentor"] } } });
    expect(r.check("Tea", say, nowhere)).toBeUndefined();
    expect(r.check("Bob", say, nowhere)).toMatchObject({ rule: "speech" });
    expect(r.check("Bob", whisper("Ana"), nowhere)).toBeUndefined();
    expect(r.check("Ana", whisper("Bob"), nowhere)).toMatchObject({ rule: "speech" });
    expect(r.check("Ana", whisper("Tea"), nowhere)).toBeUndefined();
  });

  it("actions by role, run-wide and per period", () => {
    const tt = [{ name: "lecture", seconds: 30, actions: { teacher: ["say", "wait"], "*": ["wait", "whisper"] } }, { name: "free", seconds: 30 }];
    const r = rules({ roles: { assigned: { Tea: "teacher" } }, actions: { "*": ["say", "wait", "go_to"] }, timetable: tt });
    expect(r.check("Ana", { action: "go_to", x: 0, y: 0, z: 0 }, nowhere)).toBeUndefined();
    r.startPeriod(r.inst.timetable[0]);
    expect(r.check("Ana", say, nowhere)).toMatchObject({ rule: "actions", message: "during lecture, a member may not say" });
    expect(r.check("Tea", say, nowhere)).toBeUndefined();
    r.startPeriod(r.inst.timetable[1]);
    expect(r.actionsFor("Ana")).toEqual(["say", "wait", "go_to"]);
  });

  it("a closed zone refuses anyone walking in, or to someone inside it", () => {
    const log: Record<string, unknown>[] = [];
    const r = rules({ timetable: [{ name: "night", seconds: 10, open: [] }, { name: "class", seconds: 10, open: ["hall"] }] }, log);
    const inHall: Action = { action: "go_to", x: 25, y: 64, z: 25 };
    expect(r.check("Ana", inHall, nowhere)).toBeUndefined(); // before any period every place is open
    r.startPeriod(r.inst.timetable[0]);
    expect(r.check("Ana", inHall, nowhere)).toMatchObject({ rule: "zone", message: "hall is closed now (night); you cannot go in" });
    expect(r.check("Ana", { action: "go_to", x: 0, y: 64, z: 0 }, nowhere)).toBeUndefined();
    expect(r.check("Ana", { action: "go_to_player", player: "Bob" }, (n) => (n === "Bob" ? { x: 22, z: 28 } : undefined))).toMatchObject({ rule: "zone" });
    // Inside the hall as it closed: walking within it or out is never refused.
    const inside = () => ({ x: 25, y: 64, z: 25 });
    expect(r.check("Ana", { action: "go_to", x: 21, y: 64, z: 29 }, inside)).toBeUndefined();
    expect(r.check("Ana", { action: "go_to", x: 0, y: 64, z: 0 }, inside)).toBeUndefined();
    expect(r.announcement(r.inst.timetable[0])).toBe("Now: night, for 10 seconds. Every place is closed. Anyone may speak to anyone.");
    r.startPeriod(r.inst.timetable[1]);
    expect(r.check("Ana", inHall, nowhere)).toBeUndefined();
    expect(log.filter((e) => e.kind === "period").map((e) => e.name)).toEqual(["night", "class"]);
  });

  it("reads roles from a population trait", () => {
    const r = new InstitutionRules(Institution.parse({ roles: { trait: "job" } }), [], () => {});
    expect(r.presetRoles([{ name: "Ana", profile: { job: "teacher" } }, { name: "Bob" }])).toEqual(["Bob"]);
    expect(r.roleOf("Ana")).toBe("teacher");
    expect(r.roleOf("Bob")).toBe("member");
  });

  it("finds a scenario's mistakes", () => {
    const base = { id: "inst", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 60, stepsPerAgent: 5 } };
    expect(() => Scenario.parse({ ...base, institution: { roles: { assigned: { Zed: "teacher" } }, timetable: [{ name: "a", seconds: 90, open: ["nowhere"] }] } }))
      .toThrow(/Zed, who is neither an agent nor a person in the run[\s\S]*opens nowhere, which is not a zone[\s\S]*lasts 90 s/);
    expect(() => Scenario.parse({ ...base, days: { count: 1, dayMinutes: 1 }, institution: { timetable: [{ name: "a", seconds: 30 }] } })).toThrow(/a day is the timetable once/);
    expect(Scenario.parse({ ...base, institution: { timetable: [{ name: "a", seconds: 30 }], repeat: true } }).institution?.repeat).toBe(true);
  });
});

describe("an institution in a text run", () => {
  const scenario = Scenario.parse({
    id: "inst-run", description: "A lecture, then free time.", world: "A school.",
    agents: [{ name: "Tea", description: "" }, { name: "Ana", description: "" }, { name: "Bob", description: "" }],
    actions: ["say", "whisper", "go_to", "wait"],
    zones: [{ name: "hall", x1: 20, z1: 20, x2: 30, z2: 30 }],
    institution: {
      roles: { assigned: { Tea: "teacher" }, chosen: { question: "Will you be a listener or a helper?", options: ["listener", "helper"] } },
      speech: "flat",
      timetable: [
        { name: "lecture", seconds: 20, speech: "hierarchical", open: [], brief: { teacher: "Teach the class." } },
        { name: "free", seconds: 20, open: ["hall"] },
      ],
    },
    budget: { seconds: 40, stepsPerAgent: 30 },
  });
  /** Everyone tries to speak and to walk into the hall; Ana chooses helper, Bob listener. */
  const policy = (req: CompletionRequest, call: number): string => {
    const me = /You are (\w+),/.exec(req.system)![1];
    const last = req.messages.at(-1)!.content;
    if (last.includes("listener or a helper")) return JSON.stringify({ answer: me === "Ana" ? "helper" : "listener", why: "x" });
    return call % 2 ? '{"action":"say","text":"hello all"}' : '{"action":"go_to","x":25,"y":64,"z":25}';
  };
  const run = async () => {
    const dir = mkdtempSync(join(tmpdir(), "sim-inst-"));
    const r = await runInText({ scenario, scenarioSha256: "test", backend: new ScriptedBackend("inst", policy), label: "test", seed: 0, runsDir: dir });
    const events: RunEvent[] = readFileSync(join(r.dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    return { dir: r.dir, events, summary: JSON.parse(readFileSync(join(r.dir, "institution.json"), "utf8")) };
  };

  it("assigns and asks roles, announces periods, and refuses by the period's rules", async () => {
    const { dir, events, summary } = await run();
    expect(runRow(dir).refused).toBe(summary.refusedTotal);
    const lines = viewData(dir).lines.map((l) => l.text);
    expect(lines).toContain("roles: Tea teacher, Ana helper, Bob listener");
    expect(lines).toContain("period: lecture, open: none");
    expect(summary.roles).toEqual({ Tea: "teacher", Ana: "helper", Bob: "listener" });
    expect(events.filter((e) => e.type === "world" || (e.type === "institution" && e.kind === "period")).filter((e) => e.type === "institution").map((e) => e.name)).toEqual(["lecture", "free"]);
    const refused = events.filter((e) => e.type === "institution" && e.kind === "refused");
    const lecture = refused.filter((e) => e.period === "lecture"), free = refused.filter((e) => e.period === "free");
    // In the lecture the students' public words and everyone's walks to the closed hall are refused; the teacher speaks.
    expect(lecture.some((e) => e.agent === "Ana" && e.rule === "speech")).toBe(true);
    expect(lecture.some((e) => e.agent === "Tea" && e.rule === "speech")).toBe(false);
    expect(lecture.some((e) => e.rule === "zone")).toBe(true);
    // In free time nothing is refused: speech is flat and the hall is open.
    expect(free).toEqual([]);
    expect(summary.refusedTotal).toBe(refused.length);
    // Every agent hears the World announce each period.
    const heard = events.filter((e) => e.type === "observation" && e.agent === "Bob")
      .flatMap((e) => (e.observation as { chat: { text: string }[] }).chat.map((c) => c.text));
    expect(heard.some((t) => t.startsWith("Now: lecture, for 20 seconds. Every place is closed. Only the teacher speaks to everyone."))).toBe(true);
    expect(heard.some((t) => t.startsWith("Now: free"))).toBe(true);
  });

  it("does the same twice: roles, refusals and periods are a function of the replies", async () => {
    const a = await run(), b = await run();
    const strip = (es: RunEvent[]) => es.filter((e) => e.type === "institution" || e.type === "result").map(({ t, ...rest }) => ({ ...rest, t }));
    expect(strip(b.events)).toEqual(strip(a.events));
  });
});

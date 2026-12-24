import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { helloPolicy } from "../src/llm/scripted.js";
import { Bank } from "../src/sim/economy.js";
import { RunLog, type RunEvent } from "../src/sim/log.js";
import { Project, ProjectRules, formTeams, holderOf, needsFurnace, projectProblems, questProblems, recipeWords, tellsRecipe } from "../src/sim/project.js";
import { inputsFor, RECIPES } from "../src/world/recipes.js";
import { placeGrounds } from "../src/world/grounds.js";
import { Scenario } from "../src/sim/scenario.js";
import { runInText } from "../src/sim/text-run.js";
import { restoreSimHome, TWO_ZONE, writeTwoStorey } from "./schem-fixture.js";

const CAMPUS = Project.parse(JSON.parse(readFileSync(join(import.meta.dirname, "../scenarios/campus-life.json"), "utf8")).project);
const QUESTS = CAMPUS.quests;
const project = (rooms: string[], quests = QUESTS, shelf?: string) => Project.parse({ period: "project", rooms, quests, shelf });
const events = (dir: string): RunEvent[] => readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("teams and pieces", () => {
  it("deals people first into teams of near-equal size, one per room", () => {
    expect(formTeams(["POWERVARO", "Ana", "Bruno", "Carla", "Diego", "Elena", "Felix", "Greta", "Hugo"], ["c2", "c3", "c4"]).map((t) => t.members))
      .toEqual([["POWERVARO", "Ana", "Bruno"], ["Carla", "Diego", "Elena"], ["Felix", "Greta", "Hugo"]]);
    expect(formTeams(["Ana", "Bruno", "Carla", "Diego", "Elena", "Felix", "Greta", "Hugo"], ["c2", "c3", "c4"]).map((t) => t.members.length)).toEqual([3, 3, 2]);
    expect(formTeams(["Ana", "Bruno"], ["c2", "c3", "c4"]).map((t) => t.room)).toEqual(["c2"]);
  });

  it("moves every piece on to the next member each quest, so the maker changes from one quest to the next", () => {
    const team = ["POWERVARO", "Ana", "Bruno"];
    expect([0, 1, 2].map((q) => [0, 1, 2].map((k) => holderOf(k, q, team)))).toEqual([
      ["POWERVARO", "Ana", "Bruno"], ["Ana", "Bruno", "POWERVARO"], ["Bruno", "POWERVARO", "Ana"],
    ]);
  });

  it("refuses a project whose period, rooms, maker or recipes do not hold", () => {
    const p = Project.parse({ period: "lab", rooms: ["c2", "c2", "attic"], quests: [
      { name: "a thing", make: "stone_pickaxe", steps: [{ item: "stone_pickaxe", count: 1 }], pieces: [{ name: "a", items: { cobblestone: 3 } }, { name: "b", items: { stick: 1 } }] },
      { name: "a wooden pickaxe", make: "wooden_pickaxe", steps: [{ item: "oak_planks", count: 4 }, { item: "stick", count: 4 }, { item: "wooden_pickaxe", count: 1 }], pieces: [{ name: "a log", items: { oak_log: 1 } }, { name: "r", maker: true }] },
      { name: "a cake", make: "cake", steps: [{ item: "cake", count: 1 }], pieces: [{ name: "a", maker: true }, { name: "b" }] },
    ] });
    expect(projectProblems(p, { periods: ["class"], rooms: () => ["c2"] })).toEqual([
      "the project is worked on in period lab, which is not in the timetable",
      "team room attic is not a named room of the scenario's schematic buildings",
      "two teams share a room",
      "a thing: exactly one piece is the maker's",
      "a thing: making 1 stone_pickaxe takes 2 stick, and the team has 1 by then",
      "a wooden pickaxe: making 1 wooden_pickaxe takes 3 oak_planks, and the team has 2 by then",
      "a cake: no recipe for cake (src/world/recipes.ts)",
    ]);
  });

  it("campus-life's seven quests each make their item from their pieces, more pieces and steps as they climb", () => {
    expect(QUESTS.map((q) => q.make)).toEqual(["stone_pickaxe", "wooden_pickaxe", "shield", "lantern", "iron_pickaxe", "piston", "map"]);
    for (const q of QUESTS) expect(questProblems(q)).toEqual([]);
    for (let i = 1; i < QUESTS.length; i++) expect(QUESTS[i].pieces.length + QUESTS[i].steps.length).toBeGreaterThanOrEqual(QUESTS[i - 1].pieces.length + QUESTS[i - 1].steps.length);
    expect(needsFurnace(CAMPUS)).toBe(true);
    expect(recipeWords(QUESTS[4])).toBe("an iron pickaxe (iron_pickaxe): smelt 3 raw_iron into 3 iron_ingot at the furnace, 1 coal as fuel; then craft 4 oak_planks from 1 oak_log; then craft 4 stick from 2 oak_planks; then craft 1 iron_pickaxe from 3 iron_ingot and 2 stick at a crafting table.");
  });
});

describe("a ladder of quests while a run lasts", () => {
  const roles: Record<string, string> = { Tomas: "teacher" };
  const everyone = ["POWERVARO", "Tomas", "Ana", "Bruno"];
  const setup = (rooms = ["classroom-2"], shelf?: string) => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-project-")), 0, () => 0);
    const handed: { name: string; give: Record<string, number>; take: Record<string, number> }[] = [];
    const rules = new ProjectRules(project(rooms, QUESTS, shelf), log, (name, give, take) => { handed.push({ name, give, take }); }, (n) => roles[n] ?? "student");
    const bank = new Bank({ currency: "coins", start: 0, earn: [{ kind: "project", amount: 5 }], shop: [] }, ["Tomas", "POWERVARO", "Ana", "Bruno"], log);
    rules.form(everyone);
    const period = () => log.event({ type: "institution", kind: "period", name: "project" });
    return { log, rules, bank, handed, period, events: () => events(log.dir) };
  };
  /** Tomas says or whispers a line, heard by these. */
  const tomas = (log: RunLog, action: Record<string, unknown>, heard: string[], ok = true) => {
    log.event({ type: "action", agent: "Tomas", action });
    log.event({ type: "result", agent: "Tomas", ok, message: "", heard });
  };
  /** Bruno, the maker, shows the item of the team's quest to Tomas. */
  const show = (rules: ProjectRules, who: string, make: string) => rules.observed(who, { [make]: 1 }, [{ name: "Tomas", distance: 3 }]);

  it("deals the first quest as the period first starts, and not again the next day: a quest goes on", () => {
    const { rules, handed, period } = setup();
    expect(rules.line("Ana", everyone)).toContain("first quest is handed out when project starts");
    period();
    expect(handed.map((h) => [h.name, h.give])).toEqual([["POWERVARO", { cobblestone: 3 }], ["Ana", { stick: 2 }], ["Bruno", {}]]);
    expect(rules.line("Bruno", everyone)).toContain("Quest 1 of 7: a stone pickaxe (stone_pickaxe), to show to Tomas.");
    expect(rules.line("Bruno", everyone)).toContain("POWERVARO holds 3 cobblestone; Ana holds 2 stick; you hold the recipe and make it.");
    expect(rules.line("Bruno", everyone)).toContain("You know the recipe: a stone pickaxe (stone_pickaxe): craft 1 stone_pickaxe from 3 cobblestone and 2 stick at a crafting table.");
    expect(rules.line("Bruno", everyone)).toContain("You still need 3 cobblestone from POWERVARO and 2 stick from Ana: ask for them.");
    expect(rules.line("POWERVARO", everyone)).toContain("Bruno needs your 3 cobblestone: give it to Bruno.");
    period();
    expect(handed).toHaveLength(3);
    rules.observed("POWERVARO", {}, []); rules.observed("Ana", {}, []);
    rules.observed("Bruno", { cobblestone: 3, stick: 2 }, []);
    expect(rules.line("Bruno", everyone)).toContain("Next: craft 1 stone_pickaxe at the crafting table in classroom-2 (craft).");
  });

  it("deals the next quest the moment a team shows its item, the maker moving on, and pays every member each quest", () => {
    const { rules, bank, handed, period, events } = setup();
    period();
    expect(rules.observed("Bruno", { stone_pickaxe: 1 }, [{ name: "Tomas", distance: 9 }])).toBeUndefined();
    expect(show(rules, "Bruno", "stone_pickaxe")?.name).toBe("team 1");
    expect(bank.all()).toEqual({ Tomas: 0, POWERVARO: 5, Ana: 5, Bruno: 5 });
    expect(handed.slice(3).map((h) => [h.name, h.give])).toEqual([["POWERVARO", {}], ["Ana", { oak_log: 1 }], ["Bruno", { oak_log: 1 }]]);
    expect(handed[3].take).toEqual({ cobblestone: Infinity, stick: Infinity, stone_pickaxe: Infinity });
    expect(rules.line("POWERVARO", everyone)).toContain("Quest 2 of 7: a wooden pickaxe");
    expect(rules.line("POWERVARO", everyone)).toContain("you hold the recipe and make it");
    expect(show(rules, "Bruno", "stone_pickaxe")).toBeUndefined();
    expect(events().filter((e) => e.project === "done").map((e) => [e.quest, e.of, e.make])).toEqual([[1, 7, "stone_pickaxe"]]);
    expect(events().filter((e) => e.project === "deal").map((e) => e.quest)).toEqual([1, 2]);
    expect(rules.page("POWERVARO", everyone)).toEqual(expect.arrayContaining(["Team 1, in classroom-2", "Quest 2 of 7: a wooden pickaxe", "Ana: 1 oak_log", "You: the recipe (makes it)"]));
  });

  it("leads the maker through every step of every quest from what they hold, to the last quest", () => {
    const { rules, period, log } = setup();
    period();
    for (const [i, q] of QUESTS.entries()) {
      const maker = q.pieces.findIndex((x) => x.maker), team = rules.teams[0].members, me = holderOf(maker, i, team);
      const inv: Record<string, number> = {};
      for (const p of q.pieces) for (const [item, n] of Object.entries(p.items)) inv[item] = (inv[item] ?? 0) + n;
      for (const m of team) rules.observed(m, m === me ? inv : {}, []);
      if (q.ask) {
        expect(rules.line(me, everyone)).toContain("Only Tomas knows how to make it.");
        expect(rules.line(me, everyone)).toContain(`whisper to Tomas (ask the teacher)`);
        tomas(log, { action: "say", text: recipeWords(q) }, [me]);
        expect(rules.line(me, everyone)).toContain(`Tomas told your team the recipe: ${recipeWords(q)}`);
      }
      for (let n = 0; n < 10 && !inv[q.make]; n++) {
        const m = /Next: (craft|smelt) (\d+) (\w+)/.exec(rules.line(me, everyone) ?? "");
        expect(m, `${q.name}, step ${n}: ${rules.line(me, everyone)}`).toBeTruthy();
        const need = inputsFor(m![3], Number(m![2]))!;
        for (const [item, k] of Object.entries(need.from)) inv[item] -= k;
        inv[m![3]] = (inv[m![3]] ?? 0) + need.times * RECIPES[m![3]].makes;
        rules.observed(me, inv, []);
      }
      expect(rules.line(me, everyone)).toContain("walk up to Tomas (go_to_player)");
      expect(show(rules, me, q.make)?.name).toBe("team 1");
    }
    expect(rules.line("Ana", everyone)).toContain("Your team has done all 7 quests.");
    expect(rules.page("Ana", everyone)).toContain("All 7 quests done");
    rules.write(log.dir);
    const pj = JSON.parse(readFileSync(join(log.dir, "project.json"), "utf8"));
    expect(pj).toMatchObject({ reached: { "team 1": 7 }, done: { "team 1": 7 } });
    expect(pj.finished.map((f: { quest: number }) => f.quest)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("tops up a step made short instead of stalling: a maker who crafted 4 planks of the 8 is told to craft more", () => {
    const { rules, period } = setup();
    period();
    show(rules, "Bruno", "stone_pickaxe");
    for (const m of ["Ana", "Bruno"]) rules.observed(m, {}, []);
    rules.observed("POWERVARO", { oak_log: 1, oak_planks: 2, stick: 4 }, []);
    expect(rules.line("POWERVARO", everyone)).toContain("Next: craft 4 oak_planks (craft).");
    rules.observed("POWERVARO", { oak_planks: 6, stick: 4 }, []);
    expect(rules.line("POWERVARO", everyone)).toContain("Next: craft 1 wooden_pickaxe at the crafting table in classroom-2 (craft).");
    rules.observed("POWERVARO", { oak_log: 1 }, []);
    expect(rules.line("POWERVARO", everyone)).toContain("Next: craft 4 oak_planks (craft).");
    rules.observed("POWERVARO", { oak_planks: 4 }, []);
    expect(rules.line("POWERVARO", everyone)).toContain("Next: craft 4 stick (craft).");
  });

  it("gives the teacher every recipe and the quest most teams are on to teach", () => {
    const { rules, period } = setup(["c2", "c3"]);
    const line = () => rules.line("Tomas", everyone)!;
    expect(rules.teams).toHaveLength(1);
    period();
    for (const [i, q] of QUESTS.entries()) expect(line()).toContain(`${i + 1}. ${recipeWords(q)}`);
    expect(line()).toContain("team 1 (POWERVARO, Ana and Bruno) in c2, on quest 1 of 7, a stone pickaxe");
    expect(line()).toContain("Most teams are on quest 1, a stone pickaxe: teach its recipe, step by step.");
    show(rules, "Bruno", "stone_pickaxe");
    expect(line()).toContain("Most teams are on quest 2, a wooden pickaxe");
  });

  it("tells a recipe by naming the ingredients of its last step, as said, in any case, singular or plural", () => {
    const lantern = QUESTS[3], piston = QUESTS[5];
    expect(tellsRecipe(lantern, "Put 8 iron nuggets around a torch at the table")).toBe(true);
    expect(tellsRecipe(lantern, "craft 1 lantern from 8 iron_nugget and 1 TORCH")).toBe(true);
    expect(tellsRecipe(lantern, "you need iron for a lantern")).toBe(false);
    expect(tellsRecipe(piston, "planks, cobblestone, an iron ingot and redstone")).toBe(true);
    expect(tellsRecipe(piston, "planks, cobblestone and an iron ingot")).toBe(false);
  });

  it("learns a recipe only the teacher knows when he tells a member, in words naming what goes in; asking him teaches nothing", () => {
    const { rules, period, log, events } = setup();
    period();
    for (const [i, q] of QUESTS.slice(0, 3).entries()) show(rules, holderOf(q.pieces.findIndex((x) => x.maker), i, rules.teams[0].members), q.make);
    expect(rules.line("Ana", everyone)).toContain("Quest 4 of 7: a lantern");
    log.event({ type: "action", agent: "Ana", action: { action: "whisper", player: "Tomas", text: "how do we make a lantern?" } });
    log.event({ type: "result", agent: "Ana", ok: true, message: "" });
    tomas(log, { action: "say", text: "Ask me anything about the lantern" }, ["Ana", "Bruno"]);
    tomas(log, { action: "say", text: "A lantern: 8 iron nuggets around a torch" }, ["Hugo"]);
    tomas(log, { action: "say", text: "A lantern: 8 iron nuggets around a torch" }, ["Ana"], false);
    expect(rules.line("Ana", everyone)).toContain("Only Tomas knows how to make it.");
    expect(events().some((e) => e.project === "learned")).toBe(false);
    tomas(log, { action: "whisper", player: "Ana", text: "A lantern: 8 iron nuggets around a torch" }, []);
    expect(rules.line("Bruno", everyone)).toContain("Tomas told your team the recipe: a lantern");
    expect(events().filter((e) => e.project === "learned")).toMatchObject([{ team: "team 1", quest: 4, how: "told", agent: "Ana", from: "Tomas" }]);
  });

  it("reads a recipe on the shelf, in its room only: the team learns it, and the Project line says where to read it", () => {
    const { rules, period, events } = setup(["classroom-2"], "library");
    period();
    for (const [i, q] of QUESTS.slice(0, 3).entries()) show(rules, holderOf(q.pieces.findIndex((x) => x.maker), i, rules.teams[0].members), q.make);
    expect(rules.line("Ana", everyone)).toContain("Only Tomas and the books on the library's shelf know how to make it.");
    expect(rules.line("POWERVARO", everyone)).toContain("whisper to Tomas (ask the teacher), or read it on the library's shelf (study).");
    expect(rules.study("Ana", "canteen")).toEqual({ ok: false, message: "the shelf of books is in the library: go there first (go_to_room library)" });
    expect(rules.study("Ana", "library")).toEqual({ ok: true, message: `you read the book on a lantern: ${recipeWords(QUESTS[3])} Your team knows it now. Reading ahead, the next quest: ${recipeWords(QUESTS[4])}` });
    expect(rules.line("Bruno", everyone)).toContain(`Ana read the recipe on the library's shelf: ${recipeWords(QUESTS[3])}`);
    expect(rules.study("Tomas", "library").message).toBe("you read the shelf: one book for each quest, from a stone pickaxe to a map, each with its recipe.");
    expect(events().filter((e) => e.project === "learned" || e.project === "read").map((e) => [e.project, e.how, e.agent])).toEqual([["learned", "read", "Ana"], ["read", undefined, "Ana"], ["read", undefined, "Tomas"]]);
    expect(projectProblems(project(["classroom-2"], QUESTS, "attic"), { periods: ["project"], rooms: () => ["classroom-2"] })).toContain("the shelf of recipes is in attic, which is not a named room of the scenario's schematic buildings");
  });
});

describe("the grounds, the shelf and starting over", () => {
  const roles: Record<string, string> = { Tomas: "teacher" };
  const everyone = ["POWERVARO", "Tomas", "Ana", "Bruno"];
  const PATCHES = placeGrounds([
    { kind: "wood", name: "the wood", where: "east of the campus", x: 62, z: 0 },
    { kind: "quarry", name: "the quarry", where: "north of the campus", x: 0, z: -62 },
  ], { x: 0, z: 0 }, () => 64);
  const setup = () => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-grounds-")), 0, () => 0);
    const handed: { name: string; give: Record<string, number>; take: Record<string, number> }[] = [];
    const rules = new ProjectRules(project(["classroom-2"], QUESTS, "library"), log, (name, give, take) => { handed.push({ name, give, take }); }, (n) => roles[n] ?? "student");
    rules.grounds = PATCHES;
    rules.form(everyone);
    const period = () => log.event({ type: "institution", kind: "period", name: "project" });
    return { log, rules, handed, period, events: () => events(log.dir) };
  };
  const show = (rules: ProjectRules, who: string, make: string) => rules.observed(who, { [make]: 1 }, [{ name: "Tomas", distance: 3 }]);
  const climbTo = (rules: ProjectRules, n: number) => { for (const [i, q] of QUESTS.slice(0, n).entries()) show(rules, holderOf(q.pieces.findIndex((x) => x.maker), i, rules.teams[0].members), q.make); };

  it("says what the team no longer holds, and where in the grounds it is gathered", () => {
    const { rules, period } = setup();
    period();
    // Quest 1: POWERVARO lost the cobblestone; Ana gave Bruno the sticks.
    rules.observed("POWERVARO", {}, []); rules.observed("Ana", {}, []); rules.observed("Bruno", { stick: 2 }, []);
    expect(rules.missing(rules.teams[0])).toEqual({ cobblestone: 3 });
    expect(rules.line("Bruno", everyone)).toContain("Your team no longer holds 3 cobblestone (mine stone in the quarry): gather and make it (where: the field guide on the library's shelf), or start the quest over (restart_quest).");
    expect(rules.line("Ana", everyone)).toContain("Bring what you gather to Bruno.");
    // Gathered and brought: the quest goes on as dealt.
    rules.observed("Bruno", { stick: 2, cobblestone: 3 }, []);
    expect(rules.missing(rules.teams[0])).toEqual({});
    expect(rules.line("Bruno", everyone)).toContain("Next: craft 1 stone_pickaxe");
    expect(rules.sourceWords("iron_ingot")).toBe("smelt it from raw_iron: mine iron_ore in the quarry, coal as fuel");
    expect(rules.sourceWords("stick")).toBe("craft it from oak_planks: craft it from oak_log: cut oak_log in the wood");
  });

  it("reads ahead: the next quest's recipe, known as it is dealt; the field guide stays in the reader's Project line", () => {
    const { rules, period, events } = setup();
    period();
    climbTo(rules, 2);
    const r = rules.study("Ana", "library");
    expect(r.message).toContain(`you read the book on a shield: ${recipeWords(QUESTS[2])} Reading ahead, the next quest: ${recipeWords(QUESTS[3])}`);
    expect(r.message).toContain("The field guide: the wood, east of the campus around x 62 z 0: oak_log; the quarry, north of the campus around x 0 z -62: stone (gives cobblestone), coal_ore (gives coal), iron_ore (gives raw_iron), redstone_ore (gives redstone).");
    expect(rules.line("Ana", everyone)).toContain("From the field guide: the wood, east of the campus around x 62 z 0");
    expect(rules.line("Bruno", everyone)).not.toContain("field guide:");
    climbTo(rules, 0);
    show(rules, holderOf(QUESTS[2].pieces.findIndex((x) => x.maker), 2, rules.teams[0].members), "shield");
    expect(rules.line("Bruno", everyone)).toContain(`Ana read it ahead on the library's shelf: ${recipeWords(QUESTS[3])}`);
    expect(events().filter((e) => e.project === "learned").map((e) => [e.quest, e.how])).toEqual([[4, "read ahead"]]);
    expect(rules.recipesKnown("POWERVARO")).toEqual(expect.arrayContaining(["stone_pickaxe", "wooden_pickaxe", "shield", "torch", "iron_nugget", "lantern"]));
    expect(rules.recipesKnown("POWERVARO")).not.toContain("iron_pickaxe");
  });

  it("answers a read that teaches nothing new as a wasted turn", () => {
    const { rules, period, events } = setup();
    period();
    expect(rules.study("Ana", "library").wasted).toBeUndefined();
    expect(rules.study("Ana", "library")).toMatchObject({ ok: true, wasted: "nothing new", message: expect.stringContaining("nothing new in the books for your team") });
    // A teammate who has not read the guide still learns something.
    expect(rules.study("Bruno", "library").wasted).toBeUndefined();
    expect(rules.study("Tomas", "library").wasted).toBeUndefined();
    expect(rules.study("Tomas", "library").wasted).toBe("nothing new");
    expect(events().filter((e) => e.project === "read").map((e) => (e.taught as string[]).join(","))).toEqual(["recipe 1,recipe 2,guide", "", "guide", "guide", ""]);
  });

  it("starts a quest over once a period: made items taken back, pieces dealt again, a gathered surplus kept", () => {
    const { rules, period, handed, events } = setup();
    period();
    show(rules, "Bruno", "stone_pickaxe");
    // Quest 2: Ana and Bruno gave POWERVARO their logs, who turned them all to sticks; Ana gathered 3 more logs.
    rules.observed("POWERVARO", { stick: 16 }, []); rules.observed("Ana", { oak_log: 3 }, []); rules.observed("Bruno", {}, []);
    const before = handed.length, made = { oak_planks: Infinity, stick: Infinity, wooden_pickaxe: Infinity };
    expect(rules.restart("Ana")).toMatchObject({ ok: true, message: expect.stringContaining("you started quest 2, a wooden pickaxe, over") });
    expect(handed.slice(before).map((h) => [h.name, h.give, h.take])).toEqual([
      ["POWERVARO", {}, { ...made }], ["Ana", { oak_log: 1 }, { oak_log: 2, ...made }], ["Bruno", { oak_log: 1 }, { ...made }],
    ]);
    expect(rules.restart("Bruno")).toEqual({ ok: false, message: "your team already started quest 2 over this period; it can again next period" });
    period();
    expect(rules.restart("Bruno").ok).toBe(true);
    expect(rules.restart("Tomas")).toEqual({ ok: false, message: "you are in no team" });
    expect(events().filter((e) => e.project === "restart").map((e) => [e.quest, e.agent])).toEqual([[2, "Ana"], [2, "Bruno"]]);
  });

  it("writes the team room's blackboard: the quest, the next step and its grid", () => {
    const { rules, period } = setup();
    expect(rules.board(rules.teams[0], everyone)).toEqual(["Team 1", "Quests are handed out at project"]);
    period();
    rules.observed("Bruno", { cobblestone: 3, stick: 2 }, []);
    expect(rules.board(rules.teams[0], everyone)).toEqual(["Team 1 · Quest 1 of 7: a stone pickaxe", "Next: Bruno crafts 1 stone_pickaxe", "stone_pickaxe, at the crafting table:", "[C][C][C]", "[ ][S][ ]", "[ ][S][ ]", "C = cobblestone, S = stick"]);
    climbTo(rules, 3);
    expect(rules.board(rules.teams[0], everyone)[1]).toBe("Recipe: ask Tomas, or read it on the library's shelf");
  });
});

describe("a project dealt whole", () => {
  const everyone = ["Tomas", "Ana", "Bruno"];
  const setup = () => {
    const log = new RunLog(mkdtempSync(join(tmpdir(), "sim-whole-")), 0, () => 0);
    const handed: { name: string; give: Record<string, number>; take: Record<string, number> }[] = [];
    const rules = new ProjectRules({ ...project(["classroom-2"], QUESTS, "library"), dealing: "whole" }, log, (name, give, take) => { handed.push({ name, give, take }); }, (n) => (n === "Tomas" ? "teacher" : "student"));
    const bank = new Bank({ currency: "coins", start: 0, earn: [{ kind: "project", amount: 5 }], shop: [] }, everyone, log);
    rules.form(everyone);
    log.event({ type: "institution", kind: "period", name: "project" });
    return { rules, bank, handed };
  };

  it("hands every member every piece and the recipe, a quest only the teacher knows included, and pays the same", () => {
    const { rules, bank, handed } = setup();
    expect(handed.map((h) => [h.name, h.give])).toEqual([["Ana", { cobblestone: 3, stick: 2 }], ["Bruno", { cobblestone: 3, stick: 2 }]]);
    for (const [i, q] of QUESTS.entries()) {
      for (const m of ["Ana", "Bruno"]) {
        const line = rules.line(m, everyone)!;
        expect(line).toContain(`Quest ${i + 1} of 7`);
        expect(line).toContain(`You know the recipe: ${recipeWords(q)}`);
        expect(line).toMatch(/Next: (craft|smelt)/);
        expect(line).not.toMatch(/ask|needs your|from (Ana|Bruno)|Only Tomas/);
      }
      rules.observed(i % 2 ? "Ana" : "Bruno", { [q.make]: 1 }, [{ name: "Tomas", distance: 3 }]);
      expect(bank.all()).toEqual({ Tomas: 0, Ana: 5 * (i + 1), Bruno: 5 * (i + 1) });
    }
  });

  it("counts only one's own set as missing, and starts only that over", () => {
    const { rules, handed } = setup();
    rules.observed("Ana", { stick: 2 }, []);
    expect(rules.line("Ana", everyone)).toContain("You no longer hold 3 cobblestone");
    expect(rules.line("Bruno", everyone)).toContain("Next: craft 1 stone_pickaxe");
    const before = handed.length;
    expect(rules.restart("Ana").message).toContain("what you made from your pieces was taken back");
    expect(handed.slice(before).map((h) => [h.name, h.give])).toEqual([["Ana", { cobblestone: 3, stick: 2 }]]);
    expect(rules.restart("Ana").message).toBe("you already started quest 1 over this period; you can again next period");
    expect(rules.restart("Bruno").ok).toBe(true);
    expect(rules.page("Ana", everyone)).toContain("Each of you holds every piece");
    expect(rules.board(rules.teams[0], everyone)[1]).toBe("Each of you makes it alone");
  });
});

describe("the scripted policy on a team project, in the text twin", () => {
  const prev = process.env.SIM_HOME;
  let names: string;
  beforeAll(() => { ({ names } = writeTwoStorey()); });
  afterAll(() => restoreSimHome(prev));

  const scenario = (extra: Record<string, unknown> = {}) => Scenario.parse({
    id: "project", description: "", world: "A house.",
    agents: ["Tomas", "Ana", "Bruno", "Carla", "Diego"].map((name) => ({ name, description: "" })),
    actions: ["say", "whisper", "go_to", "go_to_player", "give", "craft", "smelt", "wait"],
    zones: [TWO_ZONE],
    buildings: { list: [{ zone: "campus", schematic: "two.schem", names }] },
    days: { count: 2, dayMinutes: 1, reflection: false },
    economy: { start: 0, earn: [{ kind: "project", amount: 5 }] },
    project: { period: "project", rooms: ["classroom-1", "hall"], quests: QUESTS },
    institution: {
      roles: { assigned: { Tomas: "teacher" }, default: "student" },
      timetable: [
        { name: "class", seconds: 20, room: "classroom-1", brief: { "*": "Go to classroom-1 and listen." } },
        { name: "project", seconds: 40, brief: { teacher: "Go to classroom-1 and wait: teams come to show you what they made.", student: "Make it with your team." } },
      ],
    },
    budget: { seconds: 120, stepsPerAgent: 200 },
    ...extra,
  });

  it("teams climb several quests in a day: pieces handed to the maker, the teacher asked, crafted and smelted, shown, paid", async () => {
    const r = await runInText({ scenario: scenario(), scenarioSha256: "test", backend: helloPolicy(), label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-project-")) });
    const ev = events(r.dir);
    const done = (team: string) => ev.filter((e) => e.project === "done" && e.team === team).map((e) => e.quest);
    for (const team of ["team 1", "team 2"]) {
      expect(done(team).length, team).toBeGreaterThanOrEqual(4);
      expect(done(team)).toEqual(done(team).map((_, i) => i + 1));
    }
    expect(ev.some((e) => e.project === "learned" && e.how === "told")).toBe(true);
    expect(ev.some((e) => e.type === "action" && (e.action as { action: string }).action === "smelt")).toBe(true);
    const pj = JSON.parse(readFileSync(join(r.dir, "project.json"), "utf8"));
    const economy = JSON.parse(readFileSync(join(r.dir, "economy.json"), "utf8"));
    expect(economy.balances.Ana).toBe(5 * pj.done["team 1"]);
    expect(pj.reached["team 1"]).toBe(Math.min(pj.done["team 1"] + 1, 7));
  });

  it("a stand-in keeps its piece until a teammate speaks to it", async () => {
    const r = await runInText({ scenario: scenario(), scenarioSha256: "test", backend: helloPolicy(), agentBackends: { Ana: helloPolicy({ standIn: true }) }, label: "test", seed: 0, runsDir: mkdtempSync(join(tmpdir(), "sim-project-")) });
    const ev = events(r.dir);
    const gave = ev.findIndex((e) => e.type === "action" && e.agent === "Ana" && (e.action as { action: string }).action === "give");
    expect(gave).toBeGreaterThan(0);
    const heard = ev.slice(0, gave).some((e) => e.type === "observation" && e.agent === "Ana" && (e.observation as { chat: { from: string }[] }).chat.some((c) => c.from === "Bruno"));
    expect(heard).toBe(true);
    expect(ev.filter((e) => e.type === "action" && e.agent === "Ana" && ["say", "whisper"].includes((e.action as { action: string }).action))).toHaveLength(0);
  });
});

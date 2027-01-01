import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Observation } from "../src/agent/observation.js";
import type { RunEvent, RunLog } from "../src/sim/log.js";
import { loadScenario } from "../src/sim/scenario.js";
import { type Village, ageOn, cannotRaise, child, childName, copyVillage, dyingChance, dyingToday, foundVillage, kin, living, nextToWalk, today, villageProblems, walking } from "../src/sim/village.js";
import { VillageRules, scaleAt } from "../src/sim/village-rules.js";
import { WANTS } from "../src/sim/wants.js";
import { COME_BACK_MS, Company } from "../src/sim/company.js";
import { ASKED_MS, FIRST_ASKED_MS, Guests } from "../src/sim/guests.js";
import { arrive, chapterScenario, makeCopy, readVillage, rewindLives, saveVillage, villageLines } from "../src/sim/village-run.js";
import { STUFF, drawSecrets, secretWords, tryTogether } from "../src/world/secrets.js";
import { SHELTER_BEDS, shelter } from "../src/world/shelter.js";

const { scenario: founders } = loadScenario("scenarios/founders.json");
const found = () => foundVillage(founders, 7, "first");
const lived = (v: Village, ...to: number[]) => { for (const t of to) v.chapters.push({ runId: `run-${t}`, from: today(v), to: t, snapshot: `${v.id}-day-${t + 1}`, expecting: [], people: structuredClone(v.people) }); return v; };

describe("the variants of the founders", () => {
  const people = (id: string) => loadScenario(`scenarios/${id}.json`).scenario;
  it("change one thing each: where they settle, or what comes out in the dark", () => {
    for (const id of ["two-villages", "founders-monsters"]) {
      const s = people(id);
      expect(s.agents).toEqual(founders.agents);
      expect(s.actions).toEqual(founders.actions);
      expect(s.wild!.secrets).toEqual(founders.wild!.secrets);
    }
    expect(people("two-villages").wild!.villages.map((v) => v.people.length)).toEqual([5, 3]);
    expect(people("founders-monsters").wild!.monsters).toBe(true);
  });
  it("have a teacher to arrive, who knows invented facts of this very land", () => {
    const true_ = drawSecrets(founders.wild!.secrets!.seed, founders.wild!.secrets!.count).map(secretWords);
    const { notes } = JSON.parse(readFileSync("scenarios/people/teacher.json", "utf8")) as { notes: string[] };
    for (const n of notes) expect(true_).toContain(n);
  });
  it("have two cooks to arrive who know the same, of whom one wants to teach it", () => {
    const read = (id: string) => JSON.parse(readFileSync(`scenarios/people/${id}.json`, "utf8")) as { name: string; age: number; wants: string[]; notes: string[] };
    const [teacher, cook] = [read("cook-teacher"), read("cook")];
    expect([teacher.name, teacher.age, teacher.notes]).toEqual([cook.name, cook.age, cook.notes]);
    expect(teacher.wants).toEqual([...cook.wants, "teaching"]);
  });
});

describe("invented facts", () => {
  it("are the same for a seed, differ between seeds, and share no pair of things", () => {
    expect(drawSecrets(11, 4)).toEqual(drawSecrets(11, 4));
    expect(drawSecrets(11, 4)).not.toEqual(drawSecrets(12, 4));
    for (let seed = 0; seed < 50; seed++) {
      const all = drawSecrets(seed, 6);
      for (const s of all) { expect(new Set(s.needs).size).toBe(3); expect(s.needs.every((n) => (STUFF as readonly string[]).includes(n))).toBe(true); }
      for (const [i, s] of all.entries()) for (const t of all.slice(i + 1)) expect(s.needs.filter((n) => t.needs.includes(n)).length).toBeLessThan(2);
    }
  });
  it("answer the three things in any order, and say when two are right", () => {
    const [s] = drawSecrets(11, 1), other = STUFF.find((x) => !s.needs.includes(x))!;
    expect(tryTogether([s], [...s.needs].reverse()).secret).toBe(s);
    expect(tryTogether([s], [s.needs[0], s.needs[1], other])).toEqual({ secret: undefined, near: true });
    expect(tryTogether([s], [s.needs[0], other])).toEqual({ secret: undefined, near: false });
  });
});

describe("the shelter", () => {
  it("has a bed for each, whole, with a way in", () => {
    const { commands, door } = shelter({ x: 100, z: 50 }, 63, 8, 32);
    const at = (part: string) => commands.filter((c) => c.includes(`part=${part}`)).map((c) => c.split(" ").slice(1, 4).join(" "));
    expect(at("foot")).toHaveLength(8);
    expect(new Set([...at("foot"), ...at("head")]).size).toBe(16);
    expect(door).toEqual({ x: 100, y: 64, z: 56 });
    expect(shelter({ x: 0, z: 0 }, 0, 99, 1).commands.filter((c) => c.includes("part=foot"))).toHaveLength(SHELTER_BEDS);
  });
});

describe("a village's people", () => {
  it("are founded with their ages and what one of them knows", () => {
    const v = found();
    expect(villageProblems(v)).toEqual([]);
    expect(ageOn(v.people.find((p) => p.name === "Vera")!, 1)).toBe(31);
    expect(v.people.filter((p) => p.notes).map((p) => p.name)).toEqual(["Ines"]);
    expect(v.people.find((p) => p.name === "Ines")!.notes![0]).toContain("combine");
  });
  it("are grown, not kin and not too old to raise a child together", () => {
    const v = found();
    expect(cannotRaise(v, "Vera", "Marc", 1)).toBeUndefined();
    expect(cannotRaise(v, "Vera", "Ines", 1)).toContain("too old");
    expect(cannotRaise(v, "Vera", "Vera", 1)).toBeDefined();
    const nil = child(v, ["Vera", "Marc"], "nil", 2);
    v.people.push(nil);
    expect(nil).toMatchObject({ name: "Nil", born: 2, parents: ["Vera", "Marc"] });
    expect(nil.notes).toBeUndefined();
    expect(nil.traits.every((t) => [...v.people[0].traits, ...v.people[1].traits].includes(t))).toBe(true);
    expect(cannotRaise(v, "Vera", "Marc", 4)).toContain("too small");
    expect(cannotRaise(v, "Vera", "Marc", 7)).toBeUndefined();
    expect(cannotRaise(v, "Nil", "Pau", 12)).toContain("too young");
    expect(kin(v, "Nil", "Vera")).toBe(true);
    const lia = child(v, ["Vera", "Marc"], "Lia", 8);
    v.people.push(lia);
    expect(cannotRaise(v, "Nil", "Lia", 30)).toContain("family");
    expect(kin(v, "Nil", "Teo")).toBe(false);
  });
  it("walk at five, and die of age later rather than sooner", () => {
    const v = found();
    v.people.push(child(v, ["Vera", "Marc"], undefined, 3));
    expect(nextToWalk(v, 3)).toBe(8);
    expect(walking(v, 7)).toHaveLength(8);
    expect(walking(v, 8)).toHaveLength(9);
    expect([dyingChance(55), dyingChance(65), dyingChance(95)]).toEqual([0, 0.3, 1]);
    expect(dyingToday(v, 1)).toEqual([]);
    const gone = new Set<string>();
    for (let d = 1; d < 70; d++) for (const p of dyingToday(v, d)) gone.add(p.name);
    expect(gone.has("Ines") && gone.has("Joan")).toBe(true);
  });
  it("never share a name, whatever the parents want", () => {
    const v = found();
    expect(childName(v, "vera")).not.toBe("Vera");
    expect(childName(v, "x!")).toMatch(/^[A-Za-z]{3,16}$/);
  });
});

/** The rules over a world of plain inventories. */
function rules(v = found(), beds = 9, guests?: Guests) {
  const clock = { now: 0 }, shown: [string, string][] = [], witnesses: string[] = [];
  const bags: Record<string, Record<string, number>> = {}, events: RunEvent[] = [], ended: string[] = [];
  const r = new VillageRules(v, {
    held: (n) => bags[n] ?? {}, bedsNear: () => beds, peopleNear: () => 8, end: (n) => { ended.push(n); }, size: () => {}, asleep: () => false, where: () => ({ x: 40, y: 60, z: 0 }), show: (n, what) => { shown.push([n, what]); return witnesses; }, now: () => clock.now,
    hand: (n, give, take) => { const b = (bags[n] ??= {}); for (const [i, k] of Object.entries(take)) b[i] -= k; for (const [i, k] of Object.entries(give)) b[i] = (b[i] ?? 0) + k; },
  }, { event: (e: RunEvent) => events.push(e) } as unknown as RunLog, drawSecrets(11, 4), 16, 4, guests);
  r.morning(1);
  return { v, r, clock, shown, witnesses, bags, events, ended, raise: (a: string, b: string, name?: string) => r.act(a, { action: "raise_child", player: b, name }, {} as Observation)! };
}

describe("going up to people", () => {
  it("is nothing done when one is beside them, and is not offered to one with nothing new to say", () => {
    const { r } = rules(), o = { nearbyPlayers: [{ name: "Vera", distance: 2 }, { name: "Pau", distance: 9 }] } as Observation;
    expect(r.act("Marc", { action: "go_to_player", player: "Vera" }, o)).toMatchObject({ ok: false, wasted: "already there" });
    expect(r.act("Marc", { action: "go_to_player", player: "Pau" }, o)).toBeUndefined();
    expect(r.heldBack("Marc")).toEqual([]);
    for (let i = 0; i < 3; i++) r.act("Marc", { action: "say", text: "Let us divide the beds and the chests fairly." }, o);
    expect(r.heldBack("Marc")).toContain("go_to_player");
  });
});

describe("what one does among others", () => {
  it("is shown as they would see it, where it changes who has what", () => {
    const { r, shown } = rules();
    r.did("Joan", { action: "take", item: "bread", count: 4 }, { ok: true, message: "you took 4 bread; the chest at 5 64 0 holds bread x6, oak_log x7" });
    r.did("Rosa", { action: "store", item: "oak_log", count: 7 }, { ok: true, message: "you stored 7 oak_log; the chest at 5 64 0 holds oak_log x7" });
    r.did("Nuria", { action: "smelt", item: "raw_iron", count: 1 }, { ok: true, message: "you smelted 1 iron_ingot; 2 raw_iron still in the furnace: smelt again later to take it out" });
    r.did("Teo", { action: "look_in_chest" }, { ok: true, message: "the chest at 5 64 0 holds bread x6" });
    r.did("Teo", { action: "note", text: "Joan took bread" }, { ok: true, message: "you wrote in your notebook (3 notes)" });
    expect(shown).toEqual([
      ["Joan", "Joan took 4 bread, out of the chest at 5 64 0"], ["Rosa", "Rosa stored 7 oak_log, in the chest at 5 64 0"], ["Nuria", "Nuria smelted 1 iron_ingot"],
    ]);
  });
});

describe("what one did", () => {
  it("is remembered that day and the next, and no longer", () => {
    const { r } = rules(), of = () => r.lines("Pau").join(" | ");
    r.did("Pau", { action: "take", item: "bread", count: 4 }, { ok: true, message: "you took 4 bread; the chest at 5 64 0 holds bread x56" });
    r.did("Pau", { action: "wait", seconds: 5 }, { ok: true, message: "you waited 5 s" });
    expect(of()).toContain("you remember what you did today: took 4 bread, out of the chest at 5 64 0");
    expect(of()).not.toContain("waited");
    r.morning(2);
    r.did("Pau", { action: "eat", item: "bread" }, { ok: true, message: "you ate bread; food is now 12/20" });
    expect(of()).toContain("yesterday: took 4 bread, out of the chest at 5 64 0 | you remember what you did today: ate bread");
    expect(r.lines("Vera").join()).not.toContain("remember");
    r.morning(3);
    expect(of()).not.toContain("took");
  });
});

describe("telling what only one knows", () => {
  it("is logged with who heard it, and rests the want to teach", () => {
    const v = found(); v.people.find((p) => p.name === "Ines")!.wants = ["teaching"];
    const { r, events, clock } = rules(v), [s] = drawSecrets(11, 4), alone = { nearbyPlayers: [] } as unknown as Observation;
    r.feels("Ines", alone); clock.now = 2500;
    expect(r.feels("Ines", alone).join()).toContain("somebody to teach");
    r.did("Ines", { action: "say", text: `Take ${s.needs[0]} and ${s.needs[1]}.` }, { ok: true, message: "", heard: ["Teo"] });
    expect(events.filter((e) => e.village === "told")).toEqual([]);
    r.did("Ines", { action: "say", text: `Put ${s.needs.map((n) => n.replaceAll("_", " ")).join(", ")} together.` }, { ok: true, message: "", heard: ["Teo"] });
    expect(events.filter((e) => e.village === "told")).toMatchObject([{ agent: "Ines", secret: s.id, heard: ["Teo"] }]);
    expect(r.feels("Ines", alone).join()).not.toContain("teach");
  });
});

describe("wants", () => {
  const with_ = (...near: number[]) => ({ nearbyPlayers: near.map((distance, i) => ({ name: `N${i}`, distance })) }) as Observation;
  it("are felt once long unmet, more so later, and rest when met", () => {
    const { r, clock } = rules();
    const feels = (at: number) => { clock.now = at; return r.feels("Marc", with_(3)); };
    expect(feels(100)).toEqual([]);
    expect(feels(3100)).toEqual(["your hands feel idle"]);
    expect(feels(12100)[0]).toContain("you miss making things");
    r.did("Marc", { action: "say", text: "hello" }, { ok: true, message: "" });
    expect(feels(12200)).toHaveLength(1);
    r.did("Marc", { action: "craft", item: "stick", count: 4 }, { ok: true, message: "" });
    expect(feels(12300)).toEqual([]);
  });
  it("talk wears on one who does nothing else", () => {
    const { r } = rules(), feels = () => r.feels("Pau", with_(3)).join("; ");
    for (let i = 0; i < 6; i++) r.did("Pau", { action: "say", text: `word ${i}` }, { ok: true, message: "" });
    expect(feels()).toContain("all this talk is wearing on you");
    r.did("Pau", { action: "wait", seconds: 5 }, { ok: true, message: "" });
    expect(feels()).toContain("talk");
    r.did("Pau", { action: "dig", x: 0, y: 60, z: 0 }, { ok: true, message: "" });
    expect(feels()).not.toContain("talk");
  });
  it("one long out of sight is missed, dead or not, except by who saw the death", () => {
    const { r, v, clock, witnesses } = rules(), near = (...names: string[]) => ({ nearbyPlayers: names.map((name) => ({ name, distance: 3 })) }) as Observation;
    const others = v.people.map((p) => p.name);
    clock.now = 100;
    r.feels("Vera", near(...others)); r.feels("Joan", near(...others));
    clock.now = 10000; r.feels("Joan", near(...others));
    witnesses.push("Joan");
    r.died("Marc", 1, "Marc drowned");
    expect(r.lines("Joan").join("; ")).toContain("you were there, today, when it happened: Marc drowned");
    expect(r.lines("Vera").join("; ")).not.toContain("Marc drowned");
    clock.now = 25000;
    const rest = others.filter((n) => n !== "Marc");
    expect(r.feels("Vera", near(...rest)).join("; ")).toContain("you have not seen Marc for a day");
    clock.now = 50000;
    expect(r.feels("Joan", near(...rest)).join("; ")).not.toContain("Marc");
    v.people.push({ name: "Clara", born: -30, description: "", traits: [], arrived: 3 });
    expect(r.feels("Clara", near("Vera"))).toEqual([]);
  });
  it("the dead are found by whoever comes by", () => {
    const { r, v, events } = rules(), at = (x: number) => ({ nearbyPlayers: [], position: { x, y: 62, z: 0 } }) as unknown as Observation;
    r.died("Marc", 1, "Marc drowned");
    r.feels("Vera", at(0));
    expect(r.lines("Vera").join("; ")).not.toContain("Marc drowned");
    r.feels("Vera", at(35)); r.feels("Vera", at(35));
    expect(r.lines("Vera").filter((l) => l === "you came upon the body, today: Marc drowned")).toHaveLength(1);
    expect(events.filter((e) => e.village === "found")).toMatchObject([{ agent: "Vera", dead: "Marc" }]);
    expect(v.people.find((p) => p.name === "Vera")!.seen?.Marc).toBeUndefined();
  });
  it("what remains of the dead is taken up once, and those who see it laid down remember where", () => {
    const { r, bags, witnesses, events } = rules(), at = (x: number) => ({ nearbyPlayers: [], position: { x, y: 62, z: 0 } }) as unknown as Observation;
    r.died("Marc", 1, "Marc drowned");
    r.feels("Vera", at(35)); r.feels("Joan", at(35));
    expect([bags.Vera?.skeleton_skull, bags.Joan?.skeleton_skull]).toEqual([1, undefined]);
    expect(r.lines("Vera").join("; ")).toContain("is what remains of Marc");
    witnesses.push("Joan", "Teo");
    r.did("Vera", { action: "place", block: "skeleton_skull" }, { ok: true, message: "you placed skeleton_skull at 4 65 2" });
    for (const n of ["Vera", "Joan", "Teo"]) expect(r.lines(n).join("; ")).toContain("was laid down at 4 65 2");
    expect(r.lines("Pau").join("; ")).not.toContain("Marc");
    expect(events.filter((e) => e.village === "taken_up" || e.village === "laid_down")).toMatchObject([{ agent: "Vera", dead: "Marc" }, { there: ["Vera", "Joan", "Teo"] }]);
  });
  it("nobody misses whom they never met here", () => {
    const { r, clock } = rules(), near = { nearbyPlayers: [{ name: "Marc", distance: 3 }] } as unknown as Observation;
    r.feels("Vera", near);
    clock.now = 60000;
    const felt = r.feels("Vera", { nearbyPlayers: [] } as unknown as Observation).join("; ");
    expect(felt).toContain("you have not seen Marc");
    expect(felt).not.toContain("Rosa");
  });
  it("a body nobody has found comes to light two sunrises later, and one who knows can tell the rest", () => {
    const { r, v, clock, events } = rules(), rest = v.people.map((p) => p.name).filter((n) => n !== "Marc");
    const near = { nearbyPlayers: rest.map((name) => ({ name, distance: 3 })) } as unknown as Observation, knows = (n: string) => r.lines(n).join("; ").includes("Marc drowned");
    for (const n of rest) r.feels(n, { nearbyPlayers: ["Marc", ...rest].map((name) => ({ name, distance: 3 })) } as unknown as Observation);
    r.died("Marc", 1, "Marc drowned");
    r.morning(2);
    expect(rest.filter(knows)).toEqual([]);
    r.morning(3); r.morning(4);
    const [finder, ...others] = [...rest].sort((a, b) => Number(knows(b)) - Number(knows(a)));
    expect(rest.filter(knows)).toEqual([finder]);
    r.did(finder, { action: "say", text: "Marc is somewhere north." }, { ok: true, message: "", heard: others });
    expect(rest.filter(knows)).toEqual([finder]);
    r.did(finder, { action: "say", text: "I found Marc. Marc is dead, drowned." }, { ok: true, message: "", heard: others.slice(1) });
    expect(r.lines(others[1]).join("; ")).toContain(`${finder} told you, today: Marc drowned`);
    clock.now = 80000;
    expect(r.feels(others[1], near).join("; ")).not.toContain("Marc");
    expect(r.feels(others[0], near).join("; ")).toContain("you have not seen Marc");
    expect(events.filter((e) => e.village === "found" || e.village === "told_death")).toHaveLength(2);
  });
  it("what two said to each other of a child is remembered by both, until they have one", () => {
    const { r, bags, raise } = rules();
    r.did("Vera", { action: "whisper", player: "Marc", text: "I want a child with you." }, { ok: true, message: "" });
    r.did("Marc", { action: "whisper", player: "Vera", text: "Yes, a child, and a bed first." }, { ok: true, message: "" });
    r.morning(2);
    expect(r.lines("Vera")).toEqual(expect.arrayContaining(['you remember what you said to Marc, yesterday: "I want a child with you."', 'you remember what Marc said to you, yesterday: "Yes, a child, and a bed first."']));
    expect(r.lines("Joan").join()).not.toContain("remember what");
    bags.Vera = { bread: 9 }; raise("Vera", "Marc"); raise("Marc", "Vera");
    expect(r.lines("Marc").join()).not.toContain("you remember what");
  });
  it("say nothing of what would meet them", () => {
    for (const w of Object.values(WANTS)) for (const words of w.words) for (const a of (w as { by?: readonly string[] }).by ?? []) expect(words).not.toMatch(new RegExp(`\\b${a}\\b`));
  });
  it("quiet comes of being alone a while, and a child ends the longing for one", () => {
    const { r, v, clock } = rules();
    v.people.find((p) => p.name === "Teo")!.wants = ["quiet", "child"];
    const teo = (at: number, ...near: number[]) => { clock.now = at; return r.feels("Teo", with_(...near)).join("; "); };
    teo(0, 2);
    expect(teo(7000, 2)).toMatch(/quiet.*child|child.*quiet/);
    teo(7100); teo(8400);
    expect(teo(8500, 2)).not.toContain("quiet");
    v.people.push(child(v, ["Teo", "Nuria"], "Nil", 1));
    expect(teo(8600, 2)).not.toContain("child");
    expect(v.people.at(-1)!.wants).toContain("child");
    expect(r.feels("Nil", with_(2)).join()).not.toContain("child of your own");
  });
  it("a longing nobody was told of is felt as such, until it is spoken of", () => {
    const { r, v, clock } = rules();
    v.people.find((p) => p.name === "Teo")!.wants = ["child"];
    const teo = (at: number) => { clock.now = at; return r.feels("Teo", with_(2)).join("; "); };
    teo(0);
    expect(teo(7000)).toContain("a child of your own, and have told nobody");
    r.did("Teo", { action: "say", text: "I would like a child one day." }, { ok: true, message: "", heard: [] });
    expect(teo(7100)).toContain("told nobody");
    r.did("Teo", { action: "whisper", player: "Nuria", text: "I would like a child one day." }, { ok: true, message: "" });
    expect(teo(7200)).toMatch(/a child of your own$/);
  });
});

describe("raising a child", () => {
  it("takes both, on one day, with food and a bed, and the child is born at sunrise", () => {
    const w = rules();
    w.bags.Vera = { bread: 3 }; w.bags.Marc = { bread: 1 };
    expect(w.raise("Vera", "Marc", "Nil")).toMatchObject({ ok: true, message: expect.stringContaining("if Marc chooses it too") });
    expect(w.r.lines("Marc").join()).toContain("Vera would like to raise a child with you and call it Nil");
    expect(w.v.expecting).toEqual([]);
    expect(w.raise("Marc", "Vera", "Roc").message).toContain("are to have a child");
    expect(w.bags).toEqual({ Vera: { bread: 0 }, Marc: { bread: 0 } });
    w.r.morning(2);
    expect(w.v.people.at(-1)).toMatchObject({ name: "Nil", born: 2 });
    expect(w.r.lines("Marc").join()).toContain("your child Nil, with Vera, is newborn");
    const has = ["Vera", "Marc"].map((n) => w.r.lines(n).join().includes("you have it with you"));
    expect(has.filter(Boolean)).toHaveLength(1);
    expect(w.r.lines("Joan").join()).not.toContain("Nil");
    w.r.feels("Joan", { nearbyPlayers: ["Vera", "Marc"].map((name) => ({ name, distance: 3 })) } as unknown as Observation);
    expect(w.r.lines("Joan").join()).toMatch(/Nil, child of \w+ and \w+, is newborn and too small to walk: (Vera|Marc) has it with them/);
    expect(w.r.lines("Pau").join()).not.toContain("Nil");
  });
  it("does not happen by one's wish, over two days, or on too little", () => {
    const w = rules();
    w.raise("Vera", "Marc");
    w.r.morning(2);
    expect(w.raise("Marc", "Vera").message).toContain("if Vera chooses it too");
    expect(w.raise("Vera", "Marc").message).toContain("too little food");
    const crowded = rules(found(), 8);
    crowded.raise("Vera", "Marc");
    expect(crowded.raise("Marc", "Vera").message).toContain("no bed to spare");
  });
});

describe("the world's answers", () => {
  it("make the fourth thing out of the three, once each", () => {
    const w = rules(), [s] = drawSecrets(11, 4);
    w.bags.Teo = Object.fromEntries(s.needs.map((n) => [n, 1]));
    expect(w.r.act("Teo", { action: "combine", items: s.needs }, {} as Observation)).toMatchObject({ ok: true });
    expect(w.bags.Teo[s.gives.item]).toBe(s.gives.count);
    expect(w.v.people.find((p) => p.name === "Teo")!.notes).toEqual([secretWords(s)]);
    expect(w.r.act("Teo", { action: "combine", items: s.needs }, {} as Observation)!.message).toContain("you have no");
    expect(w.events.filter((e) => e.village === "combine" && e.secret === s.id)).toHaveLength(1);
  });
  it("tell a long life's end in the village's words, and others' deaths in the server's", () => {
    const v = found();
    v.people[0].born = -99;
    const w = rules(v);
    expect(w.ended).toEqual(["Vera"]);
    expect(w.r.died("Vera", 1, "Vera was killed")).toBe("Vera died of old age at 100");
    expect(w.r.died("Pau", 1, "Pau drowned")).toBe("Pau drowned");
    expect(living(v)).toHaveLength(6);
  });
  it("make a child small and a grown one whole", () => { expect([scaleAt(5), scaleAt(16), scaleAt(40)]).toEqual([0.6, 1, 1]); });
});

describe("a village people play in", () => {
  const near = (...names: string[]) => ({ nearbyPlayers: names.map((name) => ({ name, distance: 5 })) }) as Observation;
  it("loses nobody: one who dies is away until the sunrise, and both it and the rest remember", () => {
    const { v, r, ended } = rules(found(), 9, new Guests(() => 0, 16));
    r.fell("Marc", 1, "Marc drowned");
    expect([r.away("Marc"), r.away("Vera"), living(v).some((p) => p.name === "Marc")]).toEqual([true, false, true]);
    expect(r.rise()).toEqual(["Marc"]);
    r.morning(2);
    expect(r.away("Marc")).toBe(false);
    expect(r.lines("Marc").join()).toMatch(/you died yesterday: Marc drowned/);
    expect(r.lines("Vera").join()).toMatch(/Marc drowned, yesterday; Marc woke/);
    r.morning(4);
    expect(r.lines("Marc").join()).not.toMatch(/died/);
    for (let d = 5; d < 120; d++) r.morning(d);
    expect(ended).toEqual([]);
  });
  it("has an answer owed given first, by one villager, who may speak again for it", () => {
    const { r } = rules(found(), 9, new Guests(() => 0, 16)), o = near("Ana");
    for (let i = 0; i < 3; i++) r.act("Marc", { action: "say", text: "Let us divide the beds and the chests fairly." }, near("Vera"));
    r.heard("Ana", "where is the wheat?", ["Marc", "Vera"]);
    expect(r.heldBack("Marc")).toEqual([]);
    expect(r.lines("Marc", o).join()).toMatch(/Ana has said to you: "where is the wheat\?"/);
    expect(r.lines("Vera", o).join()).not.toMatch(/wheat/);
    r.did("Marc", { action: "say", text: "By the water, Ana." }, { ok: true, message: "you said it", heard: ["Ana", "Vera"] });
    expect(r.lines("Marc", o).join()).not.toMatch(/wheat/);
  });
});

describe("guests", () => {
  const at = (...names: string[]) => names.map((name) => ({ name, distance: 5 }));
  it("are greeted by the first to see them, and asked along by one at a time, now and then", () => {
    let t = 0;
    const g = new Guests(() => t, 16);
    g.came("Ana");
    expect(g.lines("Marc", [{ name: "Ana", distance: 30 }])).toEqual([]);
    expect(g.lines("Marc", at("Ana")).join()).toMatch(/greet them/);
    expect(g.lines("Vera", at("Ana"))).toEqual([]);
    g.spoke("Marc", ["Ana"]);
    expect(g.lines("Marc", at("Ana"))).toEqual([]);
    t = FIRST_ASKED_MS;
    expect(g.lines("Vera", at("Ana")).join()).toMatch(/ask them along/);
    expect(g.lines("Marc", at("Ana"))).toEqual([]);
    g.spoke("Vera", ["Ana"]);
    expect(g.lines("Marc", at("Ana"))).toEqual([]);
    t += ASKED_MS;
    expect(g.lines("Marc", at("Ana")).join()).toMatch(/ask them along/);
  });
  it("are answered by whom they name, and no longer waited on once gone", () => {
    const g = new Guests(() => 0, 16);
    g.heard("Ana", "Vera, come and see", ["Marc", "Vera"]);
    expect([g.owes("Marc"), g.owes("Vera")]).toEqual([false, true]);
    g.left("Ana");
    expect(g.owes("Vera")).toBe(false);
  });
  it("have time to come back before the game closes", () => {
    let t = 0;
    const c = new Company(() => t);
    c.seen(["Ana"]); c.seen([]);
    t = COME_BACK_MS - 1;
    expect(c.gone()).toBe(false);
    c.seen(["Ana"]); c.seen([]);
    t += COME_BACK_MS - 1;
    expect(c.gone()).toBe(false);
    t += 1;
    expect(c.gone()).toBe(true);
  });
});

describe("chapters", () => {
  it("begin with the founding, go on from the last sunrise, and stop where a child joins", () => {
    const v = found(), a = chapterScenario(founders, v, 3);
    expect(a.agents).toHaveLength(8);
    expect(a.wild).toMatchObject({ days: 3, villages: [{ name: "first" }] });
    expect(a.agents[0].description).not.toContain("31");
    expect(a.agents.filter((x) => x.description.includes("You have long known this, and few people do: Putting")).map((x) => x.name)).toEqual(["Ines"]);
    lived(v, 3);
    v.people.push(child(v, ["Vera", "Marc"], "Nil", 2));
    const b = chapterScenario(founders, v, 6);
    expect(b.wild).toMatchObject({ days: 3, villages: [] });
    expect(b.setup).toEqual([]);
    lived(v, 6);
    expect(chapterScenario(founders, v, 3).agents.map((x) => x.name)).toContain("Nil");
  });
  it("are copied as they stood at a sunrise: nobody dead or born after it", () => {
    const v = lived(found(), 3);
    v.chapters[0].expecting = [{ parents: ["Vera", "Marc"], name: "Nil" }];
    v.people.push(child(v, ["Vera", "Marc"], "Nil", 4));
    v.people[2].died = { day: 5, cause: "Pau starved to death" };
    v.people[1].saw = [{ day: 5, cause: "Pau starved to death" }];
    lived(v, 6);
    const c = copyVillage(v, "with-teacher", 4);
    expect(c.people[1].saw).toBeUndefined(); // what it saw on day 5 has not happened yet
    expect(today(c)).toBe(4);
    expect(c.people.map((p) => p.name)).not.toContain("Nil");
    expect(c.expecting).toEqual([{ parents: ["Vera", "Marc"], name: "Nil" }]);
    expect(living(c)).toHaveLength(8);
    expect(v.people[2].died).toBeDefined();
    expect(() => copyVillage(v, "x", 5)).toThrow("no saved sunrise of day 5: 4, 7");
    for (const old of v.chapters) delete old.people;
    expect(() => copyVillage(v, "x", 4)).toThrow("it can be copied from 7");
    expect(copyVillage(v, "x", 7).people).toEqual(v.people);
  });
  it("keep memories of the days kept, and only copies are interfered with", () => {
    const home = mkdtempSync(join(tmpdir(), "village-")), v = lived(found(), 3, 6);
    const dir = join(home, "lives", "first", "Vera"), run = (n: number) => ({ runId: `run-${n}`, scenarioId: "founders", setting: "minecraft", startedAt: "", endedAt: "", start: null, end: `sha-${n}` });
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "life.json"), JSON.stringify({ life: "first/Vera", lives: "first", agent: "Vera", head: "sha-failed", runs: [run(3), run(6), { ...run(9), runId: "failed", end: "sha-failed" }] }));
    const head = (id: string) => JSON.parse(readFileSync(join(home, "lives", id, "Vera", "life.json"), "utf8")) as { head: string; lives: string };
    rewindLives(join(home, "lives"), v);
    expect(head("first").head).toBe("sha-6");
    saveVillage(v, home);
    const c = makeCopy(readVillage("first", home)!, "with-teacher", 4, home);
    expect(head("with-teacher")).toMatchObject({ head: "sha-3", lives: "with-teacher" });
    expect(head("first").head).toBe("sha-6");
    expect(() => makeCopy(v, "with-teacher", 4, home)).toThrow("already a village");
    const teacher = { name: "Tomas", age: 40, description: "You have taught all your life." };
    expect(() => arrive(v, teacher)).toThrow("without interference");
    arrive(c, teacher);
    expect(chapterScenario(founders, c, 2).agents.map((a) => a.name)).toContain("Tomas");
    expect(villageLines(c).join("\n")).toMatch(/a copy of first from day 4[\s\S]*day 4, from outside: Tomas \(40\) arrives/);
  });
});

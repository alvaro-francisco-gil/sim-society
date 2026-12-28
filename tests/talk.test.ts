import { describe, expect, it } from "vitest";
import { FRESH_MS, Talk } from "../src/sim/talk.js";

const BEDS = "I'll take my share of 2 beds now. Let's make sure everyone else gets theirs.";

describe("talk in the open world", () => {
  it("does not let what everyone near has just heard be said again, by the speaker or another", () => {
    const t = new Talk(() => 0);
    expect(t.say("Vera", BEDS, ["Marc", "Pau"])).toBeUndefined();
    expect(t.say("Vera", BEDS, ["Marc"])).toMatchObject({ ok: false, wasted: "said already", message: expect.stringContaining("you have just said") });
    expect(t.say("Pau", `${BEDS.slice(0, -1)} too!`, ["Marc", "Vera"])?.message).toContain("Vera has just said");
  });
  it("leaves who twice repeats what was said with nothing to add, until somebody says something new", () => {
    const t = new Talk(() => 0);
    t.say("Vera", BEDS, ["Marc"]);
    t.say("Vera", BEDS, ["Marc"]);
    expect(t.quiet("Vera")).toBe(false);
    expect(t.say("Vera", BEDS, ["Marc"])?.message).toContain("nothing to add");
    expect(t.quiet("Vera")).toBe(true);
    t.say("Marc", "I will go and look for trees to the west before dark.", ["Vera"]);
    expect(t.quiet("Vera")).toBe(false);
  });
  it("lets through something new, a short yes, someone who has not heard it, and what is no longer fresh", () => {
    let now = 0;
    const t = new Talk(() => now);
    t.say("Vera", BEDS, ["Marc"]);
    expect(t.say("Marc", "I will go and look for trees to the west before dark.", ["Vera"])).toBeUndefined();
    expect(t.say("Marc", "Yes.", ["Vera"])).toBeUndefined();
    expect(t.say("Marc", "Yes.", ["Vera"])).toBeUndefined();
    expect(t.say("Vera", BEDS, ["Marc", "Joan"])).toBeUndefined();
    now = FRESH_MS + 1;
    expect(t.say("Vera", BEDS, ["Marc"])).toBeUndefined();
  });
});

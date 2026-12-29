import { describe, expect, it } from "vitest";
import { type Limits, SPARE, behindPace, chooseAccount, limitsOf, mustStop, noSpare, pickAccount } from "../src/llm/claude-account.js";

const DAY = 24 * 3600, NOW = 1_000_000_000;
/** A subscription `gone` days into its week. */
const at = (gone: number, used: number, fiveHour = 0): Limits => ({ week: { used, resetsAt: NOW + (7 - gone) * DAY }, fiveHour: { used: fiveHour, resetsAt: NOW + 3600 } });

describe("which Claude subscription a test may spend", () => {
  it("reads the limits Claude Code reports, and nothing from other lines", () => {
    const line = { type: "rate_limit_event", rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.13, resetsAt: 5 }, seven_day: { utilization: 0.31, resetsAt: 9 } } } };
    expect(limitsOf(line)).toEqual({ fiveHour: { used: 0.13, resetsAt: 5 }, week: { used: 0.31, resetsAt: 9 } });
    expect(limitsOf({ type: "result" })).toBeUndefined();
  });
  it("starts only far behind the week's pace", () => {
    expect(behindPace(at(3.5, 0.1).week!, NOW)).toBeCloseTo(0.4);
    expect(noSpare(at(3.5, 0.1), NOW)).toBeUndefined();
    expect(noSpare(at(3.5, 0.4), NOW)).toContain("10% behind");
    expect(noSpare(at(1, 0.5), NOW)).toContain("ahead of");
  });
  it("leaves room for people, however late in the week", () => {
    expect(noSpare(at(6, 0.1, SPARE.fiveHour), NOW)).toContain("five hours");
    expect(noSpare(at(6.99, 0.86), NOW)).toContain("of its week");
    expect(mustStop(at(6, 0.1, 0.79))).toBeUndefined();
    expect(mustStop(at(6, 0.1, 0.8))).toContain("five hours");
  });
  it("takes what it cannot read for a no", () => {
    expect(noSpare(undefined, NOW)).toContain("could not be read");
    expect(noSpare({ week: at(6, 0).week }, NOW)).toContain("could not be read");
    expect(() => pickAccount([], NOW)).toThrow("none is named");
  });
  it("picks the furthest behind, and says why when none may be spent", () => {
    const read = [{ account: { name: "a" }, limits: at(3.5, 0.1) }, { account: { name: "b" }, limits: at(6, 0.3) }, { account: { name: "c" }, limits: at(6, 0, 0.9) }];
    expect(pickAccount(read, NOW).account.name).toBe("b");
    expect(() => pickAccount([{ account: { name: "a" }, limits: at(1, 0.5) }], NOW)).toThrow(/a: it is/);
  });
  it("asks for Álvaro's word before a dearer model", () => {
    expect(() => chooseAccount(["login"], "opus")).toThrow("needs Álvaro's word");
  });
});

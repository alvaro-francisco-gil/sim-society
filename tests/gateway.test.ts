import { describe, expect, it } from "vitest";
import { allowListCommands, isBedrock, parseAllowList, velocityToml } from "../src/world/minecraft/gateway.js";
import { Scenario } from "../src/sim/scenario.js";

describe("the gateway for Switch players", () => {
  it("checks accounts, forwards nothing and reaches the research server on localhost only", () => {
    const toml = velocityToml({ port: 25567, backend: 25565 });
    expect(toml).toContain('bind = "127.0.0.1:25567"');
    expect(toml).toContain("online-mode = true");
    expect(toml).toContain('player-info-forwarding-mode = "none"');
    expect(toml).toContain('research = "127.0.0.1:25565"');
  });

  it("leaves on the allow-list only the run's names, and turns it on last", () => {
    expect(allowListCommands(["Old", "Ana"], ["Ana", ".Pow"])).toEqual(["whitelist remove Old", "whitelist add Ana", "whitelist add .Pow", "whitelist on"]);
  });

  it("reads the allow-list", () => {
    expect(parseAllowList("There are 2 whitelisted player(s): Ana, .Pow")).toEqual(["Ana", ".Pow"]);
    expect(parseAllowList("There are no whitelisted players")).toEqual([]);
  });

  it("tells a Switch player by Floodgate's prefix", () => {
    expect(isBedrock(".Pow")).toBe(true);
    expect(isBedrock("POWERVARO")).toBe(false);
  });

  it("takes a Switch player as a person in a scenario, and no other dotted name", () => {
    const s = { id: "t", description: "", world: "", agents: [{ name: "Ana", description: "" }], budget: { seconds: 10, stepsPerAgent: 10 } };
    expect(Scenario.parse({ ...s, humans: [".Powervaro_123"] }).humans).toEqual([".Powervaro_123"]);
    expect(() => Scenario.parse({ ...s, humans: [".Too_long_gamertag"] })).toThrow();
    expect(() => Scenario.parse({ ...s, humans: ["a.b"] })).toThrow();
  });
});

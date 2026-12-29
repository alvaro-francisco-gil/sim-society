import { describe, expect, it } from "vitest";
import { advertiseLine, allowListCommands, homeAddress, isBedrock, parseAllowList, parseConnections, velocityToml, wantsTunnel } from "../src/world/minecraft/gateway.js";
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
  it("advertises the tunnel's address to the Switch, or nothing (Geyser's own then)", () => {
    expect(advertiseLine("147.185.221.221:56389")).toBe("    advertise-addresses: ['147.185.221.221:56389']");
    expect(advertiseLine(" a.example:1, [2001:db8::1]:19133 ")).toBe("    advertise-addresses: ['a.example:1', '[2001:db8::1]:19133']");
    expect(advertiseLine("")).toBe("    advertise-addresses: []");
    expect(() => advertiseLine("x|y")).toThrow(/not an address/);
  });

  it("offers this PC's home address before the tunnel's, and only beside one", () => {
    expect(advertiseLine("a.example:1", "192.168.1.5")).toBe("    advertise-addresses: ['192.168.1.5', 'a.example:1']");
    expect(advertiseLine("192.168.1.5", "192.168.1.5")).toBe("    advertise-addresses: ['192.168.1.5']");
    expect(advertiseLine("", "192.168.1.5")).toBe("    advertise-addresses: []");
  });

  it("finds this PC's own address without sending anything", async () => {
    const a = await homeAddress();
    if (a !== undefined) expect(a).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
  });

  it("reads how each Switch's connection is doing from the gateway's log, the last answer of each", () => {
    const line = (s: string) => `[11:47:16 INFO]: ${s}\n`;
    expect(parseConnections(line("AnaS: round trip 300 ms, queued 1.5 KiB, retransmitted 4, timeouts 1") + line("Bea Two: round trip 9 ms, queued 0 B, retransmitted 0, timeouts 0")
      + line("AnaS: round trip 280 ms, queued 1.0 MiB, retransmitted 5, timeouts 1"))).toEqual([
      { player: ".AnaS", ms: 280, queuedBytes: 1048576, resent: 5, timeouts: 1 },
      { player: ".Bea_Two", ms: 9, queuedBytes: 0, resent: 0, timeouts: 0 },
    ]);
    expect(parseConnections(line("No players are connected over NetherNet."))).toEqual([]);
  });

  it("brings its playit.gg tunnel only for a Switch away from home, with a key, and not beside the play world's", () => {
    const away = { advertise: "147.185.221.221:56389", key: "k", playTunnel: "" };
    expect(wantsTunnel(away)).toBe(true);
    expect(wantsTunnel({ ...away, advertise: "" })).toBe(false);
    expect(wantsTunnel({ ...away, key: "" })).toBe(false);
    expect(wantsTunnel({ ...away, playTunnel: "running" })).toBe(false);
    expect(wantsTunnel({ ...away, playTunnel: "exited" })).toBe(true);
  });
});

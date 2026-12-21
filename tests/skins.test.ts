import { describe, expect, it } from "vitest";
import { defaultSkin, offlineUuid, skinCommands, skinProfiles } from "../src/world/minecraft/skins.js";

describe("a role's skin, through a default skin the pack replaces", () => {
  it("picks the default skin the 1.21.1 client draws for an offline name (checked against Java's UUID)", () => {
    expect(offlineUuid("Tomas")).toBe("c55f5276-9794-3aa9-bb04-9ebc88097d07");
    // Math.floorMod(UUID.nameUUIDFromBytes("OfflinePlayer:" + name).hashCode(), 18), from jshell.
    expect(["Tomas", "Ana", "Elena", "POWERVARO", "Diego", "Greta"].map((n) => defaultSkin(offlineUuid(n))))
      .toEqual(["slim/steve", "slim/steve", "slim/steve", "slim/sunny", "wide/zuri", "wide/makena"]);
  });

  it("gives the wearer a UUID drawing a wide default nobody else in the run is drawn with", () => {
    const everyone = ["Tomas", "Ana", "Bruno", "Carla", "Diego", "Elena", "Felix", "Greta", "Hugo", "POWERVARO"];
    const [p] = skinProfiles(everyone, [{ name: "Tomas", file: "teacher.png" }]);
    const others = everyone.filter((n) => n !== "Tomas").map((n) => defaultSkin(offlineUuid(n)));
    expect(p.texture).toMatch(/^wide\//);
    expect(others).not.toContain(p.texture);
    expect(defaultSkin(p.uuid)).toBe(p.texture);
    expect(skinProfiles(everyone, [{ name: "Tomas", file: "teacher.png" }])).toEqual([p]);
    expect(skinCommands([p])).toEqual(["simkit noskins", `simkit skin Tomas ${p.uuid} ${p.texture} teacher.png`]);
  });
});

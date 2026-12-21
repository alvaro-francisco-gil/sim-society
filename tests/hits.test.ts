import { describe, expect, it } from "vitest";
import { FACING_DEGREES, HEAR_BLOCKS, SEE_BLOCKS, facing, perceive } from "../src/world/hits.js";

/** Mineflayer's yaw facing from one spot to another: 0 faces -z. */
const toward = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(-(to.x - from.x), -(to.z - from.z));
const at = (x: number, z: number) => ({ x, y: 65.62, z });
const hit = { by: "POWERVARO", victim: "Tomas", at: { x: 0, y: 65, z: 0 } };

describe("hits are seen, heard or felt, never judged", () => {
  it("knows where one faces: 0 faces -z, and a spot within the field of view is faced", () => {
    expect(facing({ name: "A", eye: at(0, 10), yaw: 0 }, { x: 0, y: 65, z: 0 })).toBe(true);
    expect(facing({ name: "A", eye: at(0, 10), yaw: Math.PI }, { x: 0, y: 65, z: 0 })).toBe(false);
    const off = ((FACING_DEGREES - 5) * Math.PI) / 180, past = ((FACING_DEGREES + 5) * Math.PI) / 180;
    expect(facing({ name: "A", eye: at(0, 10), yaw: off }, { x: 0, y: 65, z: 0 })).toBe(true);
    expect(facing({ name: "A", eye: at(0, 10), yaw: past }, { x: 0, y: 65, z: 0 })).toBe(false);
  });

  it("the one hit feels it, those facing it in sight see it, those near hear it, the rest and the hitter notice nothing", () => {
    const onlookers = [
      { name: "POWERVARO", eye: at(1, 0), yaw: toward(at(1, 0), hit.at) },
      { name: "Tomas", eye: at(0, 0), yaw: 1 },
      { name: "Ana", eye: at(0, 6), yaw: toward(at(0, 6), hit.at) },
      { name: "Bruno", eye: at(SEE_BLOCKS - 1, 0), yaw: toward(at(SEE_BLOCKS - 1, 0), hit.at) },
      { name: "Carla", eye: at(0, -5), yaw: toward(hit.at, at(0, -5)) },
      { name: "Diego", eye: at(-6, 0), yaw: toward(at(-6, 0), hit.at) },
      { name: "Elena", eye: at(SEE_BLOCKS + 2, 0), yaw: toward(at(SEE_BLOCKS + 2, 0), hit.at) },
    ];
    const wall = (from: { x: number }) => from.x > -1; // Diego, to the west, is behind a wall
    const out = perceive(hit, onlookers, wall);
    expect(out.map((p) => [p.name, p.how, p.line])).toEqual([
      ["Tomas", "felt", "POWERVARO hit you"],
      ["Ana", "saw", "You saw POWERVARO hit Tomas"],
      ["Bruno", "saw", "You saw POWERVARO hit Tomas"],
      ["Carla", "heard", "You heard a hit nearby"],
      ["Diego", "heard", "You heard a hit nearby"],
    ]);
    expect(HEAR_BLOCKS).toBeLessThan(SEE_BLOCKS);
  });
});

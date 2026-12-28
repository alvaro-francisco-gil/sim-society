import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const physics = require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] });
const AABB = require(physics.replace(/index\.js$/, "lib/aabb.js"));

describe("the patched physics (patches/prismarine-physics)", () => {
  const box = (x: number, z: number) => new AABB(x - 0.3, 62, z - 0.3, x + 0.3, 63.8, z + 0.3);
  it("a body pressed to a wall stays outside it, wherever the wall stands", () => {
    for (let w = -300; w <= 300; w++) {
      const south = new AABB(0, 62, w - 1, 1, 63, w), north = new AABB(0, 62, w, 1, 63, w + 1);
      expect(Math.abs(south.computeOffsetZ(box(0.5, w + 0.3), -0.1)), `wall at ${w}`).toBeLessThan(1e-6);
      expect(Math.abs(north.computeOffsetZ(box(0.5, w - 0.3), 0.1)), `wall at ${w}`).toBeLessThan(1e-6);
      expect(south.intersects(box(0.5, w + 0.3))).toBe(false);
    }
  });
});

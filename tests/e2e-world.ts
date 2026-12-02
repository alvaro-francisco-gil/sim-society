import { listSnapshots, reset, snapshot } from "../src/world/minecraft/server.js";

/** E2e tests start from the untouched world in snapshot `base`, made from a fresh world the
 *  first time: blocks placed and trees cut by earlier runs must not leak into a test. */
export async function baseSnapshot(): Promise<string> {
  if (!listSnapshots().includes("base")) {
    await reset();
    await snapshot("base");
  }
  return "base";
}

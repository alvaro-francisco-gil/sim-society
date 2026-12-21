import { describe, expect, it } from "vitest";
import { stateIdPerWindow } from "../src/world/minecraft/body.js";

/** A protocol client that records what it writes and lets a test deliver packets. */
function fakeClient() {
  const listeners = new Map<string, ((p: { windowId: number; stateId: number }) => void)[]>(), written: [string, Record<string, unknown>][] = [];
  const client = {
    on(event: string, l: (p: { windowId: number; stateId: number }) => void) { listeners.set(event, [...(listeners.get(event) ?? []), l]); },
    write(name: string, params: Record<string, unknown>) { written.push([name, params]); },
  };
  const deliver = (event: string, p: { windowId: number; stateId: number }) => listeners.get(event)?.forEach((l) => l(p));
  return { client, deliver, written };
}

describe("a window click carries its own window's state id", () => {
  it("is not taken from the player inventory's packets, nor from a give's, while a crafting table is open", () => {
    const f = fakeClient();
    stateIdPerWindow(f.client);
    f.deliver("window_items", { windowId: 1, stateId: 15 });
    f.deliver("set_slot", { windowId: 1, stateId: 17 });
    f.deliver("set_slot", { windowId: 0, stateId: 9 }); // Paper's offhand slot after a click in the table
    f.deliver("set_slot", { windowId: -2, stateId: 0 }); // a give
    f.client.write("window_click", { windowId: 1, stateId: 0, slot: 5 });
    f.client.write("window_click", { windowId: 0, stateId: 0, slot: 36 });
    f.client.write("window_click", { windowId: 1, stateId: -1, slot: -999 }); // Mineflayer asking for the whole window
    f.client.write("chat_message", { message: "hi" });
    expect(f.written).toEqual([
      ["window_click", { windowId: 1, stateId: 17, slot: 5 }],
      ["window_click", { windowId: 0, stateId: 9, slot: 36 }],
      ["window_click", { windowId: 1, stateId: -1, slot: -999 }],
      ["chat_message", { message: "hi" }],
    ]);
  });
});

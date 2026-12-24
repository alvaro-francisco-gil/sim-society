import { describe, expect, it } from "vitest";
import { onStop } from "../src/sim/on-stop.js";

describe("onStop", () => {
  it("undoes on SIGINT and exits 130 when nothing else listens", () => {
    const done: string[] = [], exits: number[] = [];
    onStop(() => done.push("gateway closed"), (c) => exits.push(c));
    process.emit("SIGINT");
    expect(done).toEqual(["gateway closed"]);
    expect(exits).toEqual([130]);
    expect(process.listenerCount("SIGTERM")).toBe(0);
  });

  it("undoes on SIGTERM with 143, once", () => {
    const done: string[] = [], exits: number[] = [];
    onStop(() => done.push("x"), (c) => exits.push(c));
    process.emit("SIGTERM");
    process.emit("SIGTERM");
    expect(done).toEqual(["x"]);
    expect(exits).toEqual([143]);
  });

  it("leaves the exit to a later listener, and runs ahead of it", () => {
    const order: string[] = [], exits: number[] = [];
    const later = () => order.push("buildings");
    process.once("SIGINT", later);
    onStop(() => order.push("gateway"), (c) => exits.push(c));
    process.emit("SIGINT");
    expect(order).toEqual(["gateway", "buildings"]);
    expect(exits).toEqual([]);
  });

  it("does nothing once dropped", () => {
    const done: string[] = [];
    const drop = onStop(() => done.push("x"), () => {});
    drop();
    expect(process.listenerCount("SIGINT")).toBe(0);
    expect(done).toEqual([]);
  });
});

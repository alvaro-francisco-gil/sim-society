import { describe, expect, it } from "vitest";
import { describeModels, parseLocks, vllmPort } from "../scripts/gpu-status.js";

describe("pnpm gpu:status", () => {
  it("reads flock holders and waiters from /proc/locks, and nothing else", () => {
    expect(parseLocks([
      "71: FLOCK  ADVISORY  WRITE 1271069 00:1e:183469248 0 EOF",
      "71: -> FLOCK  ADVISORY  WRITE 1271473 00:1e:183469248 0 EOF",
      "71:  -> FLOCK  ADVISORY  WRITE 1272943 00:1e:183469248 0 EOF",
      "4: POSIX  ADVISORY  WRITE 11248 00:1e:20165552 0 EOF",
      "12: OFDLCK ADVISORY  READ -1 00:1e:213254 100 100",
    ].join("\n"))).toEqual([
      { pid: 1271069, inode: 183469248, waiting: false },
      { pid: 1271473, inode: 183469248, waiting: true },
      { pid: 1272943, inode: 183469248, waiting: true },
    ]);
  });

  it("finds the port of a vllm serve command line", () => {
    expect(vllmPort(["/x/bin/python", "/x/bin/vllm", "serve", "Qwen/Qwen3-4B-AWQ", "--host", "127.0.0.1", "--port", "8020"])).toBe(8020);
    expect(vllmPort(["/x/bin/vllm", "serve", "m", "--port=8001"])).toBe(8001);
    expect(vllmPort(["vllm", "serve", "m"])).toBe(8000);
    expect(vllmPort(["node", "serve", "--port", "3000"])).toBeUndefined();
    expect(vllmPort(["grep", "vllm serve"])).toBeUndefined();
  });

  it("names the base model and each adapter with its base", () => {
    expect(describeModels({ data: [
      { id: "Qwen/Qwen3-4B-AWQ", root: "Qwen/Qwen3-4B-AWQ", parent: null },
      { id: "teacher-lora", root: "/adapters/teacher", parent: "Qwen/Qwen3-4B-AWQ" },
    ] })).toEqual(["model Qwen/Qwen3-4B-AWQ", "adapter teacher-lora (on Qwen/Qwen3-4B-AWQ)"]);
  });
});

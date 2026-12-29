import { afterEach, describe, expect, it, vi } from "vitest";
import { LlmMind } from "../src/agent/mind.js";
import { CompletionRequest, LlmBackend } from "../src/llm/backend.js";
import { OpenAiCompatibleBackend, REPLY_TOKENS, splitThinking } from "../src/llm/openai-compatible.js";
import { loadScenario } from "../src/sim/scenario.js";
import { Observation } from "../src/agent/observation.js";

afterEach(() => vi.unstubAllGlobals());

const answering = (message: object) => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ choices: [{ message }] })));
  vi.stubGlobal("fetch", fetch);
  return () => JSON.parse(String(fetch.mock.calls.at(-1)![1].body));
};

describe("thinking before a reply (mind.think)", () => {
  it("splits the thought from the reply, and leaves no reply when the thought was cut off", () => {
    expect(splitThinking("<think>\nred first\n</think>\n\n{\"a\":1}")).toEqual({ text: "{\"a\":1}", thinking: "red first" });
    expect(splitThinking("<think>\nred fi")).toEqual({ text: "", thinking: "red fi" });
    expect(splitThinking("{\"a\":1}")).toEqual({ text: "{\"a\":1}" });
    expect(splitThinking("{\"a\":1}", "red first")).toEqual({ text: "{\"a\":1}", thinking: "red first" });
  });

  it("asks the server to think only when told to, with room for the thought", async () => {
    const b = new OpenAiCompatibleBackend({ baseUrl: "http://x/v1", model: "Qwen/Qwen3-4B-AWQ", extraBody: { chat_template_kwargs: { enable_thinking: false } } });
    const sent = answering({ content: "{}" });
    await b.complete({ system: "s", messages: [] });
    expect(sent()).toMatchObject({ max_tokens: REPLY_TOKENS, chat_template_kwargs: { enable_thinking: false } });
    await b.complete({ system: "s", messages: [], thinkTokens: 1000 });
    expect(sent()).toMatchObject({ max_tokens: REPLY_TOKENS + 1000, chat_template_kwargs: { enable_thinking: true } });
  });

  it("asks to go before the others at the server only for a run with people in it", async () => {
    const b = new OpenAiCompatibleBackend({ baseUrl: "http://x/v1", model: "m" }), sent = answering({ content: "{}" });
    await b.complete({ system: "s", messages: [] });
    expect(sent()).not.toHaveProperty("priority");
    b.first = true;
    await b.complete({ system: "s", messages: [] });
    expect(sent().priority).toBeLessThan(0);
  });

  it("logs the thought with the call and never remembers it", async () => {
    const asked: CompletionRequest[] = [];
    const llm: LlmBackend = { id: "t", complete: async (r) => { asked.push(r); return { text: '{"action":"wait","seconds":1}', thinking: "secret", latencyMs: 1 }; } };
    const mind = new LlmMind(llm, { persona: { name: "Ana", description: "" }, world: "", memorySteps: 4, temperature: 0, thinkTokens: 50 });
    const o: Observation = { t: 0, position: { x: 0, y: 0, z: 0 }, health: 20, food: 20, timeOfDay: 0, inventory: {}, nearbyBlocks: {}, nearbyPlayers: [], chat: [] };
    const step = await mind.decide(o);
    await mind.decide(o);
    expect(step.attempts[0].thinking).toBe("secret");
    expect(asked[1].thinkTokens).toBe(50);
    expect(JSON.stringify(asked[1].messages)).not.toContain("secret");
  });

  it("is off by default, and refuses a name that is no agent", () => {
    const file = "scenarios/teach-skill-v2.json";
    expect(loadScenario(file).scenario.mind.think).toBeUndefined();
    expect(loadScenario(file, ['mind.think={"tokens":800,"agents":["Tomas"]}']).scenario.mind.think).toEqual({ tokens: 800, agents: ["Tomas"] });
    expect(() => loadScenario(file, ['mind.think={"tokens":800,"agents":["Nobody"]}'])).toThrow(/not one of the scenario's agents/);
  });
});

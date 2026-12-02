import { ChatMessage, LlmBackend } from "../llm/backend.js";
import { ActionName, Decision, actionDocs, parseDecision } from "./actions.js";
import { Observation, renderObservation } from "./observation.js";

export interface Persona { name: string; description: string }

export interface MindConfig {
  persona: Persona;
  /** The situation all agents share, from the scenario. */
  world: string;
  memorySteps: number;
  temperature: number;
  seed?: number;
  /** The actions on offer; all when absent. */
  actions?: readonly ActionName[];
}

export interface MindStep {
  decision?: Decision;
  attempts: { reply: string; error?: string; latencyMs: number; inputTokens?: number; outputTokens?: number }[];
}

/** One agent's mind: observation in, one validated action out. Memory is the last N exchanges. */
export class LlmMind {
  private history: ChatMessage[] = [];
  constructor(private llm: LlmBackend, private c: MindConfig) {}

  systemPrompt(): string {
    return [
      `You are ${this.c.persona.name}, a person living in a Minecraft world with other people.`,
      this.c.persona.description,
      `The situation: ${this.c.world}`,
      `Each turn you see what you perceive and choose one action.`,
      actionDocs(this.c.actions),
    ].join("\n\n");
  }

  async decide(o: Observation): Promise<MindStep> {
    const user: ChatMessage = { role: "user", content: renderObservation(o) };
    const messages = [...this.history, user];
    const step: MindStep = { attempts: [] };
    for (let attempt = 0; attempt < 2 && !step.decision; attempt++) {
      const res = await this.llm.complete({
        system: this.systemPrompt(), messages, temperature: this.c.temperature,
        seed: this.c.seed === undefined ? undefined : this.c.seed + attempt,
      });
      try {
        step.decision = parseDecision(res.text, this.c.actions);
        step.attempts.push({ reply: res.text, latencyMs: res.latencyMs, inputTokens: res.inputTokens, outputTokens: res.outputTokens });
        this.history.push(user, { role: "assistant", content: JSON.stringify({ ...step.decision.action }) });
      } catch (e) {
        const error = (e as Error).message;
        step.attempts.push({ reply: res.text, error, latencyMs: res.latencyMs });
        messages.push({ role: "assistant", content: res.text }, { role: "user", content: `That reply was not usable (${error}). Answer again with one valid JSON action only.` });
      }
    }
    this.history = this.history.slice(-2 * this.c.memorySteps);
    return step;
  }
}

/**
 * What has been said among people in the open world, so that nobody says again what everyone near has just heard
 * (docs/wild.md, "Talk"). Eight founders on Qwen3-8B agreed to share the beds, then told one another so in the same words
 * for five minutes, each answer the cue for the next (2026-12-28). A person would have noticed.
 */
import type { ActionResult } from "./run.js";
import { contentWords } from "./words.js";

/** How long something said is still fresh in everyone's mind. */
export const FRESH_MS = 300_000;
/** At least this share of a message's words in one earlier message, and it says nothing new. */
export const ECHO_SHARE = 0.75;

interface Said { by: string; words: Set<string>; t: number; heard: Set<string> }

export class Talk {
  private said: Said[] = [];
  constructor(private now: () => number = Date.now) {}

  /** Refuses a message all of `near` have just heard, from the speaker or from another; else it is remembered as said. */
  say(by: string, text: string, near: readonly string[]): ActionResult | undefined {
    const t = this.now(), words = new Set(contentWords(text));
    this.said = this.said.filter((s) => t - s.t < FRESH_MS);
    if (words.size >= 3) {
      const knows = (s: Said, who: string) => s.by === who || s.heard.has(who);
      const before = this.said.findLast((s) => [by, ...near].every((n) => knows(s, n)) && [...words].filter((w) => s.words.has(w)).length / words.size >= ECHO_SHARE);
      if (before) return { ok: false, wasted: "said already", message: `you did not say it: ${before.by === by ? "you have just said as much" : `${before.by} has just said as much`}, and everyone here heard it` };
    }
    this.said.push({ by, words, t, heard: new Set(near) });
    return undefined;
  }
}

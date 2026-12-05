/**
 * Conversational rhythm (Collins' entrainment): who speaks after whom and how fast, how bursty
 * each speaker is, whether turns alternate, and whether a reply reuses the words it answers.
 * Read from a run's log alone: a message is a say or whisper whose result succeeded.
 */
import type { Action } from "../agent/actions.js";
import type { RunEvent } from "../sim/log.js";

/** A message counts as a reply to the one before it within this time. */
export const REPLY_MS = 15_000;

/** `heard`: under hearing by distance, the agents a public message reached (logged with its result). */
export interface Message { agent: string; t: number; text: string; private: boolean; to?: string; heard?: string[] }

export interface RhythmAnalysis {
  messages: number;
  /** Per speaker: messages, words, share of all messages, burstiness of the gaps between their messages. */
  speakers: Record<string, { messages: number; words: number; share: number; burstiness?: number }>;
  /** "A>B": B's message came next after A's, within REPLY_MS. */
  follows: Record<string, number>;
  /** Share of consecutive messages that change speaker: 1 alternates, 0 a monologue. */
  turnTaking?: number;
  /** Median ms from a message to a reply by someone else. */
  medianReplyMs?: number;
  /** Burstiness of all gaps: -1 regular, 0 random (Poisson), toward 1 bursts and silences. */
  burstiness?: number;
  /** Mean word overlap (Jaccard of content words) of a reply with what it answers, minus the mean
   *  overlap of messages by different speakers that are not replies: above 0, replies echo. */
  lexicalAlignment?: { replies: number; baseline: number; excess: number; n: number };
}

const STOP = new Set("the and for you are with that this have will was but not can all our your from they them their what when then there here just like let lets its it's also into out about would could should been were has had how who why yes okay sure we us me my i a an of to in on at is be do".split(" "));

export function contentWords(text: string): Set<string> {
  return new Set((text.toLowerCase().match(/[a-z_']+/g) ?? []).filter((w) => w.length >= 3 && !STOP.has(w)));
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 0;
  let both = 0;
  for (const w of a) if (b.has(w)) both++;
  return both / (a.size + b.size - both);
}

/** B = (σ − μ) / (σ + μ) of the gaps (Goh and Barabási 2008); undefined under three gaps. */
export function burstiness(times: number[]): number | undefined {
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  if (gaps.length < 3) return undefined;
  const mu = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mu) ** 2, 0) / gaps.length);
  return sd + mu === 0 ? undefined : round3((sd - mu) / (sd + mu));
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : undefined; };

export function messagesOf(events: RunEvent[]): Message[] {
  const pending = new Map<string, Action>();
  const out: Message[] = [];
  for (const e of events) {
    if (!e.agent) continue;
    if (e.type === "action") pending.set(e.agent, e.action as Action);
    else if (e.type === "result") {
      const a = pending.get(e.agent);
      pending.delete(e.agent);
      if (!e.ok || !a) continue;
      if (a.action === "say") out.push({ agent: e.agent, t: e.t, text: a.text, private: false, ...(Array.isArray(e.heard) ? { heard: e.heard as string[] } : {}) });
      else if (a.action === "whisper") out.push({ agent: e.agent, t: e.t, text: a.text, private: true, to: a.player });
    }
  }
  return out;
}

export function analyzeRhythm(events: RunEvent[]): RhythmAnalysis {
  const ms = messagesOf(events);
  const speakers: RhythmAnalysis["speakers"] = {};
  for (const m of ms) {
    const s = (speakers[m.agent] ??= { messages: 0, words: 0, share: 0 });
    s.messages++;
    s.words += m.text.split(/\s+/).filter(Boolean).length;
  }
  for (const [n, s] of Object.entries(speakers)) {
    s.share = round3(s.messages / ms.length);
    const b = burstiness(ms.filter((m) => m.agent === n).map((m) => m.t));
    if (b !== undefined) s.burstiness = b;
  }
  const follows: Record<string, number> = {}, latencies: number[] = [];
  const words = ms.map((m) => contentWords(m.text));
  const replyOverlap: number[] = [];
  let changes = 0;
  for (let i = 1; i < ms.length; i++) {
    const a = ms[i - 1], b = ms[i];
    if (a.agent !== b.agent) changes++;
    if (a.agent !== b.agent && b.t - a.t <= REPLY_MS) {
      follows[`${a.agent}>${b.agent}`] = (follows[`${a.agent}>${b.agent}`] ?? 0) + 1;
      latencies.push(b.t - a.t);
      replyOverlap.push(jaccard(words[i - 1], words[i]));
    }
  }
  // Baseline: messages by different speakers that are not next to each other.
  const base: number[] = [];
  for (let i = 0; i < ms.length && base.length < 5000; i++)
    for (let j = i + 2; j < ms.length && base.length < 5000; j++)
      if (ms[i].agent !== ms[j].agent) base.push(jaccard(words[i], words[j]));
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  return {
    messages: ms.length, speakers, follows,
    ...(ms.length > 1 ? { turnTaking: round3(changes / (ms.length - 1)) } : {}),
    ...(latencies.length ? { medianReplyMs: median(latencies) } : {}),
    ...(burstiness(ms.map((m) => m.t)) !== undefined ? { burstiness: burstiness(ms.map((m) => m.t)) } : {}),
    ...(replyOverlap.length && base.length
      ? { lexicalAlignment: { replies: round3(mean(replyOverlap)), baseline: round3(mean(base)), excess: round3(mean(replyOverlap) - mean(base)), n: replyOverlap.length } }
      : {}),
  };
}

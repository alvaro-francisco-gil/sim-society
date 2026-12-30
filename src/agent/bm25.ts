/**
 * BM25, the lexical relevance a memory stream and a skill library retrieve by (docs/memory.md): offline,
 * deterministic, no model and no GPU. Memories here are short lines in the world's own words (block,
 * item and player names), where shared words carry most of the signal.
 */

const STOP = new Set(("a an and are as at be but by did do for from had has have he her his i in is it its me my no not of on or our " +
  "she so that the their them then there they this to was we were what when where which who will with you your").split(" "));

/** Lowercase words of two letters or more, stop words dropped; a compound name ("red_wool") also gives its parts. */
export function tokens(text: string): string[] {
  const out: string[] = [];
  for (const w of text.toLowerCase().split(/[^a-z0-9_]+/)) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.push(w);
    if (w.includes("_")) for (const p of w.split("_")) if (p.length >= 2 && !STOP.has(p)) out.push(p);
  }
  return out;
}

/** The BM25 score of each document for the query (k1 1.2, b 0.75; idf never negative). */
export function bm25(query: readonly string[], docs: readonly (readonly string[])[], k1 = 1.2, b = 0.75): number[] {
  const n = docs.length;
  if (!n || !query.length) return docs.map(() => 0);
  const avg = docs.reduce((s, d) => s + d.length, 0) / n || 1;
  const terms = [...new Set(query)];
  const df = new Map(terms.map((t) => [t, docs.filter((d) => d.includes(t)).length]));
  return docs.map((d) => {
    let score = 0;
    for (const t of terms) {
      const f = d.filter((x) => x === t).length;
      if (!f) continue;
      const idf = Math.log(1 + (n - df.get(t)! + 0.5) / (df.get(t)! + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avg));
    }
    return score;
  });
}

/** Rough tokens of a text for a prompt budget: about four characters each. */
export const approxTokens = (text: string): number => Math.ceil(text.length / 4);

/** The share of two texts' words that both have. */
export function alike(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const both = [...a].filter((t) => b.has(t)).length;
  return both / (a.size + b.size - both || 1);
}

/**
 * A transmission chain's fidelity curve (src/sim/chain.ts): each link's test pad graded as the judge
 * grades a teach-skill test, in chain order, and how much was lost at each hand-over. Not the judge.
 */
import { scoreTest } from "../judge/metrics.js";
import type { RunEvent } from "../sim/log.js";

export interface ChainAnalysis {
  mode: string;
  rule: string;
  /** In chain order: link 0 is the one who knew the rule. Links never tested (removed) are absent. */
  links: { link: number; agent: string; from?: string; score: number; exact: boolean }[];
  /** Score lost at each hand-over: link i-1's score minus link i's, where both were tested. */
  drops: { link: number; drop: number }[];
  summary: { links: number; first?: number; last?: number; meanDrop?: number; exactLinks: number; chance: number };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function analyzeChain(events: RunEvent[]): ChainAnalysis | undefined {
  const setup = events.find((e) => e.type === "world" && e.chain === "setup");
  if (!setup) return undefined;
  const pattern = setup.pattern as string[];
  const links = events.filter((e) => e.type === "world" && e.chain === "test")
    .map((e) => {
      const s = scoreTest(pattern, e.pad as string[]);
      return { link: Number(e.link), agent: String(e.agent), ...(e.from ? { from: String(e.from) } : {}), score: s.score, exact: s.exact };
    })
    .sort((a, b) => a.link - b.link);
  const byLink = new Map(links.map((l) => [l.link, l]));
  const drops = links.filter((l) => byLink.has(l.link - 1)).map((l) => ({ link: l.link, drop: round3(byLink.get(l.link - 1)!.score - l.score) }));
  return {
    mode: String(setup.mode), rule: String(setup.rule), links, drops,
    summary: {
      links: links.length,
      ...(links.length ? { first: links[0].score, last: links.at(-1)!.score } : {}),
      ...(drops.length ? { meanDrop: round3(drops.reduce((a, d) => a + d.drop, 0) / drops.length) } : {}),
      exactLinks: links.filter((l) => l.exact).length,
      chance: round3(1 / Number(setup.kinds)),
    },
  };
}

/**
 * Invented facts of an open world (docs/wild.md, "What nobody knows"). Models arrive knowing Minecraft, so nothing in it can
 * be taught to them. These are drawn from a seed and written nowhere a model has read: three things put together make a
 * fourth, worth having. One is found by trying, or by being told. An attempt with two of the three right says so, or
 * nobody would find any: there are 220 ways to choose three of twelve.
 */
import { rng } from "../sim/teach.js";

/** What secrets are made of: things found within a day's walk of most places. */
export const STUFF = ["stick", "cobblestone", "dirt", "sand", "wheat_seeds", "charcoal", "gravel", "oak_sapling", "white_wool", "leather", "feather", "flint"] as const;
/** What they give, the most useful first. */
const GIFTS: readonly { item: string; count: number }[] = [
  { item: "bread", count: 4 }, { item: "iron_pickaxe", count: 1 }, { item: "torch", count: 12 }, { item: "bone_meal", count: 12 }, { item: "iron_axe", count: 1 }, { item: "glass", count: 8 },
];

export interface Secret { id: string; needs: string[]; gives: { item: string; count: number } }

/** The world's secrets: `count` of them, from a seed; no two share more than one ingredient. */
export function drawSecrets(seed: number, count: number): Secret[] {
  const next = rng(seed), out: Secret[] = [];
  for (let tries = 0; out.length < count && tries < 10_000; tries++) {
    const left: string[] = [...STUFF], needs: string[] = [];
    while (needs.length < 3) needs.push(...left.splice(Math.floor(next() * left.length), 1));
    needs.sort();
    if (out.some((s) => s.needs.filter((n) => needs.includes(n)).length > 1)) continue;
    out.push({ id: `secret-${out.length + 1}`, needs, gives: GIFTS[out.length % GIFTS.length] });
  }
  if (out.length < count) throw new Error(`no ${count} secrets fit ${STUFF.length} things`);
  return out;
}

/** What comes of putting things together: a secret, how near it was, or a refusal. */
export function tryTogether(secrets: readonly Secret[], items: readonly string[]): { secret?: Secret; near: boolean } {
  const put = [...new Set(items)];
  const secret = put.length === 3 ? secrets.find((s) => s.needs.every((n) => put.includes(n))) : undefined;
  return { secret, near: !secret && secrets.some((s) => s.needs.filter((n) => put.includes(n)).length === 2) };
}

/** The secrets somebody's words give away: all that is needed is named. */
export const toldIn = (secrets: readonly Secret[], text: string): Secret[] => {
  const words = text.toLowerCase().replaceAll("_", " ");
  return secrets.filter((s) => s.needs.every((n) => words.includes(n.replaceAll("_", " "))));
};

/** A secret as one who knows it would write it down. */
export const secretWords = (s: Secret): string => `Putting ${s.needs[0]}, ${s.needs[1]} and ${s.needs[2]} together (combine) makes ${s.gives.count} ${s.gives.item}.`;

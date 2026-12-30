/**
 * What people want besides staying alive (docs/wild.md, "Wants"). Each has a few of these, different from the next person's,
 * and a want long unmet is felt, in words, until something is done that meets it: a feeling, never an instruction, and never
 * what would help. That needs which fade and are told in words make days more like human ones: Desire-driven autonomy
 * (arXiv 2412.06435).
 */
import type { ActionName } from "../agent/actions.js";

interface Want {
  /** Doing one of these, with success, meets it. */
  by?: readonly ActionName[];
  /** Ticks unmet before it is felt, and before it is felt strongly. */
  after: readonly [number, number];
  words: readonly [string, string];
}

export const WANTS = {
  making: { by: ["craft", "smelt"], after: [3000, 12000], words: ["your hands feel idle", "you miss making things: your hands have been idle for far too long"] },
  building: { by: ["build", "place"], after: [4000, 16000], words: ["you keep picturing something you built yourself standing here", "it gnaws at you that nothing here is your own work"] },
  growing: { by: ["plant", "breed", "milk"], after: [4000, 16000], words: ["you miss tending something that grows", "you ache for soil and animals of your own to look after"] },
  roaming: { by: ["explore"], after: [3000, 9000], words: ["you are restless", "you feel shut in: you have seen nothing new for far too long"] },
  finding: { by: ["combine"], after: [5000, 16000], words: ["you wonder what there is to find out about this land", "it nags at you that this land keeps its secrets"] },
  /** Met by telling somebody what only one knows. */
  teaching: { after: [2000, 9000], words: ["you miss having somebody to teach", "it weighs on you that what you know might end with you"] },
  /** Met by a while with nobody near. */
  quiet: { after: [4000, 12000], words: ["you have had people around you for a good while, and would not mind some quiet", "you are worn thin by people: you have not had a moment alone for far too long"] },
  /** Met by a child of one's own, and felt only at an age to have one. */
  child: { after: [6000, 48000], words: ["you catch yourself thinking of a child of your own", "you long for a child of your own"] },
} as const satisfies Record<string, Want>;
export type WantName = keyof typeof WANTS;
export const WANT_NAMES = Object.keys(WANTS) as [WantName, ...WantName[]];

/** What takes one's mind off talk: something done with the hands or the feet. */
export const DOING: ReadonlySet<ActionName> = new Set(["collect", "hunt", "breed", "milk", "craft", "smelt", "plant", "place", "build", "dig", "combine", "explore", "sleep"]);
/** How it feels to have said so many things since one last did any, as anyone would feel it. */
export const talkedOut = (said: number): string | undefined => said >= 14 ? "you are sick of talk that goes round and round" : said >= 6 ? "all this talk is wearing on you" : undefined;

/** How long alone meets the want for quiet, in ticks. */
export const QUIET_TICKS = 1200;

/** Which of one's wants an action done meets. */
export const metBy = (wants: readonly WantName[], action: ActionName): WantName[] => wants.filter((w) => (WANTS[w] as Want).by?.includes(action));

/** One want in words, unmet for so many ticks; undefined while it is not felt. */
export function felt(want: WantName, unmet: number): string | undefined {
  const { after, words } = WANTS[want];
  return unmet >= after[1] ? words[1] : unmet >= after[0] ? words[0] : undefined;
}

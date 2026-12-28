/**
 * Whether a change to the cameras made films better or worse: every recorded run is planned again with the code as it
 * is, no game and no graphics card, and compared with the scores last accepted (`SIM_HOME/film/scores.json`).
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { simHome } from "../env.js";
import { type Planned, plan } from "./film.js";
import { TAPE_FILE } from "./tape.js";

/** `view`: how much of whom each shot is about is seen, over the film, in %. `leftOut`: shots no still camera could take. */
export interface Score { seconds: number; shots: number; view: number; leftOut: number }
/** The newest recordings, so a check stays under a minute as they grow in number. */
const NEWEST = 8, SECONDS = 60, SLACK = 3;

export function score(planned: readonly Pick<Planned, "from" | "until" | "shown">[], leftOut: number): Score {
  const ms = planned.reduce((n, s) => n + s.until - s.from, 0);
  return { seconds: Math.round(ms / 1000), shots: planned.length, view: ms ? Math.round((planned.reduce((n, s) => n + s.shown * (s.until - s.from), 0) / ms) * 100) : 0, leftOut };
}

/** What got worse, if anything: a poorer view, or more left out. */
export function worsened(now: Score, was: Score): string | undefined {
  const what = [...(now.view < was.view - SLACK ? [`view ${was.view} to ${now.view} %`] : []), ...(now.leftOut > was.leftOut ? [`${was.leftOut} to ${now.leftOut} shots left out`] : [])];
  return what.length ? what.join(", ") : undefined;
}

export function check(accept = false): { lines: string[]; worse: string[] } {
  const runs = join(simHome(), "runs"), file = join(simHome(), "film", "scores.json");
  const taped = readdirSync(runs).filter((r) => existsSync(join(runs, r, TAPE_FILE))).sort().slice(-NEWEST);
  // Nothing to compare is not "no worse".
  if (!taped.length) throw new Error("no recorded run on this machine to check the cameras on: pnpm sim run scenarios/picnic.json records one");
  const before = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}) as Record<string, Score>, next = { ...before }, lines: string[] = [], worse: string[] = [];
  for (const run of taped) {
    const { planned, missed } = plan({ run, out: "", seconds: SECONDS }), now = score(planned, missed.length), was = before[run], bad = was && worsened(now, was);
    lines.push(`${run}: ${now.shots} shots, ${now.seconds} s, ${now.view} % in view, ${now.leftOut} left out${was ? ` (before: ${was.shots}, ${was.seconds} s, ${was.view} %, ${was.leftOut})` : " (new)"}${bad ? "  WORSE" : ""}`);
    if (bad) worse.push(`${run}: ${bad}`);
    if (accept || !was) next[run] = now;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(next, null, 2) + "\n");
  return { lines, worse: accept ? [] : worse };
}

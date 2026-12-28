/** The cut of a film: the shots alone, one after another. */
export interface Part { from: number; until: number }
/** What someone says or does, in ms of the footage. */
export type Line = { from: number; until: number; agent: string } & ({ text: string; to?: string; does?: undefined } | { does: string })

/** What is kept beside a film (`<film>.json`): where it comes from and what is heard in it, in ms of the film. */
export interface Take { run: string; title: string; scenario: string; date: string; backend: string; seconds: number; missed: string[]; lines: Line[] }

/** When a moment of the footage comes in the film. */
export function when(parts: readonly Part[], t: number): number {
  return parts.reduce((at, p) => at + Math.max(0, Math.min(t, p.until) - p.from), 0);
}

export const retime = (parts: readonly Part[], lines: readonly Line[]): Line[] => lines.map((l) => ({ ...l, from: when(parts, l.from), until: when(parts, l.until) }));

/**
 * Frames the screen gave half drawn: a black band over the picture, in one of eight of a film made beside a model server
 * (2026-12-28). They are told by their pure black: 16 % of the picture and up, where a whole one of the game has 5 at most.
 */
const TORN = 12, BLACK = `blackframe=amount=0:threshold=17`;
export const tornFilter = `${BLACK},metadata=print:key=lavfi.blackframe.pblack:file=-`;

/** The longest wait for a whole frame within the parts, in ms, from what `tornFilter` prints: the picture stands still that long. */
export function longestTear(printed: string, parts: readonly Part[]): number {
  let since: number | undefined, longest = 0;
  for (const [, time, black] of printed.matchAll(/pts_time:([\d.]+)\s+lavfi\.blackframe\.pblack=(\d+)/g)) {
    const t = Number(time) * 1000;
    if (Number(black) < TORN || !parts.some((p) => t >= p.from && t < p.until)) { if (since !== undefined) longest = Math.max(longest, t - since); since = undefined; } else since ??= t;
  }
  return longest;
}

/** The parts as an ffmpeg filter graph from [0:v] to [cut]: in place of a torn frame the one before it stays. */
export function graph(parts: readonly Part[]): string {
  const s = (ms: number) => (ms / 1000).toFixed(3);
  return [`[0:v]${BLACK},metadata=select:key=lavfi.blackframe.pblack:value=${TORN}:function=less,fps=30,split=${parts.length}${parts.map((_, i) => `[i${i}]`).join("")}`,
    ...parts.map((p, i) => `[i${i}]trim=${s(p.from)}:${s(p.until)},setpts=PTS-STARTPTS[p${i}]`),
    `${parts.map((_, i) => `[p${i}]`).join("")}concat=n=${parts.length}:v=1,fps=30[cut]`].join(";");
}

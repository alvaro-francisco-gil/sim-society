/** The cut of a film: the shots alone, one after another. */
export interface Part { from: number; until: number }
/** What someone says, or hands over, in ms of the footage. */
export type Line = { from: number; until: number; agent: string } & ({ text: string; to?: string; gift?: undefined } | { gift: string })

/** When a moment of the footage comes in the film. */
export function when(parts: readonly Part[], t: number): number {
  return parts.reduce((at, p) => at + Math.max(0, Math.min(t, p.until) - p.from), 0);
}

export const retime = (parts: readonly Part[], lines: readonly Line[]): Line[] => lines.map((l) => ({ ...l, from: when(parts, l.from), until: when(parts, l.until) }));

/** The parts as an ffmpeg filter graph from [0:v] to [cut]. */
export function graph(parts: readonly Part[]): string {
  const s = (ms: number) => (ms / 1000).toFixed(3);
  return [`[0:v]split=${parts.length}${parts.map((_, i) => `[i${i}]`).join("")}`,
    ...parts.map((p, i) => `[i${i}]trim=${s(p.from)}:${s(p.until)},setpts=PTS-STARTPTS[p${i}]`),
    `${parts.map((_, i) => `[p${i}]`).join("")}concat=n=${parts.length}:v=1,fps=30[cut]`].join(";");
}

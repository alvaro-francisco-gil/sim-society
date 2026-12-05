/**
 * Hearing by distance, shared by both worlds: with a scenario's `hearing`, a public message reaches
 * only the agents within sayRadius blocks (and, with wallsBlock, with nothing solid on the line
 * between their eyes: Minecraft only, the text plane has no walls). Without it, chat is
 * server-wide, as in Minecraft, and a single `say` is a broadcast.
 */
export interface Hearing { sayRadius: number; wallsBlock?: boolean; whisperRadius?: number }

/** What a public message is told back to its speaker under hearing by distance. */
export function heardMessage(text: string, heard: readonly string[]): string {
  return `you said "${text}"; ${heard.length ? `heard by ${heard.join(", ")}` : "nobody was close enough to hear you"}`;
}

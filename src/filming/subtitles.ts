/** The footage's words as subtitles, and the line that says what the footage is. */
import type { Line } from "./edit.js";

const clock = (ms: number) => { const c = Math.round(ms / 10); return `${Math.floor(c / 360000)}:${String(Math.floor(c / 6000) % 60).padStart(2, "0")}:${String(Math.floor(c / 100) % 60).padStart(2, "0")}.${String(c % 100).padStart(2, "0")}`; };
const plain = (s: string) => s.replace(/[{}\\]/g, "").replace(/\s+/g, " ");

/** Two people talking at once are both read: a line under another's is stacked by the renderer. */
export function subtitles(lines: readonly Line[], label: string): string {
  const row = (style: string, from: number, until: number, text: string) => `Dialogue: 0,${clock(from)},${clock(until)},${style},,0,0,0,,${text}`;
  return ["[Script Info]", "ScriptType: v4.00+", "PlayResX: 1920", "PlayResY: 1080", "WrapStyle: 0", "", "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV",
    "Style: Said,Noto Sans,46,&H00FFFFFF,&H00201A17,&H00000000,0,1,3,0,2,220,220,56", "Style: Label,Noto Sans,28,&H00FFFFFF,&H00201A17,&H00000000,0,1,2,0,7,40,40,32", "",
    "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    row("Label", 0, 36_000_000, plain(label)),
    ...lines.map((l) => row("Said", l.from, l.until, l.gift !== undefined ? `{\\i1}${plain(l.agent)} ${plain(l.gift)}{\\i0}` : `{\\b1}${plain(l.agent)}${l.to ? ` to ${plain(l.to)}` : ""}:{\\b0} ${plain(l.text)}`))].join("\n") + "\n";
}

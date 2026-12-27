/** The look: a workbench, wool blocks, square-headed learners and their notebooks. */
import "@fontsource-variable/bricolage-grotesque";
import "@fontsource/kalam/400.css";
import type { CSSProperties, ReactNode } from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import type { StandsFor, Tone } from "../story.js";

export const C = { table: "#dfe7e4", ink: "#17262b", soft: "#4a5d62", line: "#b9c8c4", white: "#ffffff", paper: "#fffdf3", rule: "#c9dbe8", bad: "#c2382b", good: "#1f7a4d", other: "#8a6a12" };
export const TONE: Record<Tone, string> = { good: C.good, bad: C.bad, other: "#d9a520" };
export const STANDS: Record<StandsFor, { label: string; colour: string }> = {
  typical: { label: "Typical case", colour: C.ink }, exception: { label: "Exception", colour: "#8a4b08" }, anecdote: { label: "Anecdote", colour: "#5b3a8c" },
};
export const SANS = "'Bricolage Grotesque Variable', sans-serif", HAND = "Kalam, cursive";

const WOOL: Record<string, string> = { red: "#b02e26", blue: "#3c62c4", yellow: "#f6c927", green: "#5e8b1d", white: "#e9ecec", black: "#23262b", orange: "#f07613", purple: "#8932b8", pink: "#ed8dac", lime: "#80c71f", cyan: "#169c9c", brown: "#835432", gray: "#5b6468", magenta: "#c74ebd", light_blue: "#3ab3da", light_gray: "#9d9d97" };
const wool = (block: string) => WOOL[block.replace(/_wool$/, "")];

/** 0 to 1 from a frame on, over `d` frames. */
export function useIn(from: number, d = 12): number {
  return interpolate(useCurrentFrame(), [from, from + d], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
}

/** Text the review measures: it must fit its box, stay on screen and keep clear of other text. */
export function Box({ name, style, children }: { name: string; style?: CSSProperties; children: ReactNode }) {
  return <div data-box={name} style={style}>{children}</div>;
}

/** A wool block with its weave; an unknown or empty slot is an outline. */
export function Block({ block, size, appear = 1 }: { block?: string; size: number; appear?: number }) {
  const colour = block ? wool(block) : undefined;
  if (!colour) return <div style={{ width: size, height: size, boxSizing: "border-box", border: `4px dashed ${C.line}`, borderRadius: 8 }} />;
  const cell = size / 8;
  return (
    <div style={{ width: size, height: size, borderRadius: 6, opacity: Math.min(1, appear * 2), transform: `translateY(${(1 - appear) * -60}px)`, backgroundColor: colour, boxShadow: `inset 0 ${-cell}px 0 rgba(0,0,0,.22), inset 0 ${cell / 2}px 0 rgba(255,255,255,.28), 0 6px 0 rgba(23,38,43,.18)`,
      backgroundImage: `repeating-linear-gradient(90deg, rgba(0,0,0,.09) 0 ${cell}px, transparent ${cell}px ${2 * cell}px), repeating-linear-gradient(0deg, rgba(255,255,255,.1) 0 ${cell}px, transparent ${cell}px ${2 * cell}px)` }} />
  );
}

const PEOPLE = [
  { hair: "#3b2417", skin: "#e0a77c", shirt: "#d9622b" }, { hair: "#1d1d24", skin: "#b97a52", shirt: "#2f6f8f" },
  { hair: "#a5481f", skin: "#f0c39c", shirt: "#6b4a9b" }, { hair: "#6b6f75", skin: "#8d5a3b", shirt: "#3f7d4e" },
];
const FACE = ["hhhhhhhh", "hhhhhhhh", "hssssssh", "ssssssss", "swessews", "sssnnsss", "sssmmsss", "ssssssss"];

/** A learner's head and shoulders; looks follow the name, so a name looks the same in every video. */
export function Person({ name, size }: { name: string; size: number }) {
  const f = useCurrentFrame(), p = PEOPLE[[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % PEOPLE.length];
  const blink = f % 97 < 4, u = size / 8;
  const fill: Record<string, string> = { h: p.hair, s: p.skin, w: blink ? p.skin : "#fff", e: blink ? p.hair : "#26324a", n: "rgba(0,0,0,.18)", m: "rgba(70,20,10,.55)" };
  return (
    <svg width={size} height={size * 1.4} viewBox={`0 0 ${size} ${size * 1.4}`} style={{ transform: `translateY(${Math.sin(f / 22) * 3}px)`, flex: "none" }}>
      <rect x={-u} y={size} width={size + 2 * u} height={size * 0.4} fill={p.shirt} />
      <rect width={size} height={size} fill={p.skin} />
      {FACE.flatMap((row, y) => [...row].map((c, x) => <rect key={`${x}-${y}`} x={x * u} y={y * u} width={u + 0.5} height={u + 0.5} fill={fill[c]} />))}
    </svg>
  );
}

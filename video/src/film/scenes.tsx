import { OffthreadVideo, staticFile, useCurrentFrame } from "remotion";
import type { Film, FilmScene, Pads, Shown } from "../story.js";
import { Block, Box, C, HAND, Person, TONE, useIn } from "./look.js";

type S<K extends FilmScene["kind"]> = Extract<Film["scenes"][number], { kind: K }>;

function Line({ from, children }: { from: number; children: string }) {
  const p = useIn(from, 14);
  return <Box name="line" style={{ opacity: p, transform: `translateY(${(1 - p) * 24}px)`, textWrap: "balance" }}>{children}</Box>;
}

function Claim({ s }: { s: S<"claim"> }) {
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 24, fontSize: 88, fontWeight: 700, lineHeight: 1.22, letterSpacing: "-0.02em", maxWidth: 1600 }}>
      {s.lines.map((l, i) => <Line key={i} from={s.beats[i].from}>{l}</Line>)}
    </div>
  );
}

function Points({ s }: { s: S<"points"> }) {
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", gap: 40 }}>
      <Box name="title" style={{ fontSize: 68, fontWeight: 700, letterSpacing: "-0.02em" }}>{s.title}</Box>
      <div style={{ display: "flex", flexDirection: "column", gap: 30, fontSize: 48, lineHeight: 1.25, maxWidth: 1560, borderLeft: `8px solid ${C.ink}`, paddingLeft: 44 }}>
        {s.points.map((l, i) => <Line key={i} from={s.beats[i].from}>{l}</Line>)}
      </div>
    </div>
  );
}

function Page({ label, text, from, width }: { label: string; text: string; from: number; width: number }) {
  const p = useIn(from, 16), size = text.length > 200 ? 38 : 44, row = size * 1.5;
  return (
    <div style={{ width, opacity: p, transform: `translateY(${(1 - p) * 40}px)` }}>
      <Box name="page-label" style={{ fontSize: 34, fontWeight: 700, marginBottom: 14 }}>{label}</Box>
      <Box name="page" style={{ fontFamily: HAND, fontSize: size, lineHeight: `${row}px`, padding: `${row / 2}px 44px`, backgroundColor: C.paper, borderRadius: 6, boxShadow: "0 10px 0 rgba(23,38,43,.14)",
        backgroundImage: `repeating-linear-gradient(transparent 0 ${row - 2}px, ${C.rule} ${row - 2}px ${row}px)`, backgroundPositionY: row / 2 - 6 }}>{text}</Box>
    </div>
  );
}

function Note({ s }: { s: S<"note"> }) {
  const last = s.beats.length - 1, stamp = useIn(s.beats[last].from, 10), two = s.notes.length === 2;
  return (
    <div style={{ height: "100%", display: "flex", gap: 60, alignItems: "center" }}>
      <Who name={s.agent!} />
      <div style={{ display: "flex", flexDirection: "column", gap: 34, flex: 1 }}>
        <div style={{ display: "flex", gap: 48, alignItems: "flex-start" }}>
          {s.notes.map((n, i) => <Page key={i} {...n} from={s.beats[Math.min(i, last)].from} width={two ? 690 : 1200} />)}
        </div>
        {two && <Box name="stamp" style={{ opacity: stamp, fontSize: 48, fontWeight: 700, color: s.same ? C.bad : C.other }}>{s.same ? "Word for word the same" : "The note changed"}</Box>}
      </div>
    </div>
  );
}

function Who({ name }: { name: string }) {
  return (
    <div style={{ width: 210, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
      <Person name={name} size={170} />
      <Box name="who" style={{ fontSize: 40, fontWeight: 700 }}>{name}</Box>
    </div>
  );
}

const ROW = 1180;
function Row({ label, blocks, right, from, step }: { label: string; blocks: string[]; right?: string[]; from: number; step: number }) {
  const f = useCurrentFrame(), size = Math.min(130, (ROW - 14 * (blocks.length - 1)) / blocks.length);
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 40 }}>
      <Box name="row" style={{ width: 230, fontSize: 38, fontWeight: 600, lineHeight: 1.15, height: size, display: "flex", alignItems: "center" }}>{label}</Box>
      <div style={{ display: "flex", gap: 14 }}>
        {blocks.map((b, i) => {
          const a = step ? Math.min(1, Math.max(0, (f - from - i * step) / 6)) : 1, ok = right && b === right[i];
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
              <Block block={a > 0 ? b : undefined} size={size} appear={a} />
              {right && <div style={{ height: 44, fontSize: 44, lineHeight: "44px", fontWeight: 800, color: ok ? C.good : C.bad, opacity: f >= from + blocks.length * step + 4 ? 1 : 0 }}>{ok ? "✓" : "✕"}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PadPair({ pads, from, step, agent }: { pads: Pads; from: number; step: number; agent: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
      <Box name="pad-label" style={{ fontSize: 44, fontWeight: 700, color: C.soft }}>{pads.label}</Box>
      <Row label={`${agent} laid`} blocks={pads.laid} right={pads.right} from={from} step={step} />
      <Row label="Right answer" blocks={pads.right} from={from} step={0} />
    </div>
  );
}

/** What a sentence shows: its pads one after another over the sentence, the first ones built block by block. */
function ShownNow({ shown, beat, agent }: { shown: Shown; beat: { from: number; to: number }; agent: string }) {
  const f = useCurrentFrame(), p = useIn(beat.from, 10);
  if ("thought" in shown) return (
    <Box name="thought" style={{ opacity: p, background: C.white, borderRadius: 28, padding: "44px 56px", fontSize: 54, lineHeight: 1.3, maxWidth: 1300, boxShadow: "0 10px 0 rgba(23,38,43,.12)" }}>“{shown.thought}”</Box>
  );
  const each = (beat.to - beat.from) / shown.pads.length, i = Math.min(shown.pads.length - 1, Math.max(0, Math.floor((f - beat.from) / each))), pads = shown.pads[i];
  return <PadPair pads={pads} from={beat.from + i * each} step={each > 60 ? Math.min(9, (each * 0.6) / pads.laid.length) : 0} agent={agent} />;
}

function Learner({ s, beat }: { s: S<"learner">; beat: number }) {
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", gap: 40 }}>
      <Box name="title" style={{ fontSize: 60, fontWeight: 700, letterSpacing: "-0.02em" }}>{s.title}</Box>
      <div style={{ flex: 1, display: "flex", gap: 60, alignItems: "center" }}>
        <Who name={s.agent!} />
        <ShownNow shown={s.show[beat]} beat={s.beats[beat]} agent={s.agent!} />
      </div>
    </div>
  );
}

function Wall({ s }: { s: S<"wall"> }) {
  const f = useCurrentFrame(), colourFrom = s.beats[Math.min(1, s.beats.length - 1)].from, legend = useIn(colourFrom + 20);
  const cols = 8, width = (1760 - 50 * (s.groups.length - 1)) / s.groups.length, size = Math.min(50, (width - 8 * (cols - 1)) / cols);
  return (
    <div style={{ height: "100%", display: "flex", flexDirection: "column", gap: 28 }}>
      <Box name="title" style={{ fontSize: 60, fontWeight: 700, letterSpacing: "-0.02em" }}>{s.title}</Box>
      <div style={{ display: "flex", gap: 50 }}>
        {s.groups.map((g, gi) => (
          <div key={gi} style={{ width }}>
            <Box name="group" style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.2, height: 84, marginBottom: 16 }}>{g.label}</Box>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, ${size}px)`, gap: 8 }}>
              {[...g.learners].sort((a, b) => a - b).map((k, i) => {
                const on = f >= colourFrom + (i + gi * 4) * 0.7;
                return <div key={i} style={{ height: size, borderRadius: 5, background: on ? TONE[s.classes[k].tone] : C.line }} />;
              })}
            </div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 70, opacity: legend }}>
        {s.classes.map((k) => (
          <div key={k.label} style={{ display: "flex", gap: 20, alignItems: "center" }}>
            <div style={{ width: 40, height: 40, borderRadius: 5, background: TONE[k.tone] }} />
            <Box name="count" style={{ fontSize: 72, fontWeight: 800 }}>{k.n}</Box>
            <Box name="class" style={{ fontSize: 34, lineHeight: 1.2, maxWidth: 340 }}>{k.label}</Box>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The game, as recorded; its own words are written in the picture. */
function Footage({ s }: { s: S<"footage"> }) {
  return <Box name="clip" style={{ width: 1216, height: 684, margin: "0 auto", fontSize: 28 }}><OffthreadVideo muted src={staticFile(s.clip)} style={{ display: "block", width: "100%", height: "100%", borderRadius: 8 }} /></Box>;
}

export function SceneBody({ scene, beat }: { scene: Film["scenes"][number]; beat: number }) {
  switch (scene.kind) {
    case "claim": return <Claim s={scene} />;
    case "points": return <Points s={scene} />;
    case "note": return <Note s={scene} />;
    case "learner": return <Learner s={scene} beat={beat} />;
    case "footage": return <Footage s={scene} />;
    case "wall": return <Wall s={scene} />;
  }
}

import { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Sequence, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame } from "remotion";
import type { Film as FilmData } from "../story.js";
import { Box, C, SANS, STANDS, useIn } from "./look.js";
import { SceneBody } from "./scenes.js";

type SceneData = FilmData["scenes"][number];

/** Logs the box of every measured text, for review.ts. */
function Measure() {
  const frame = useCurrentFrame();
  useEffect(() => {
    const h = delayRender("measuring");
    document.fonts.ready.then(() => requestAnimationFrame(() => {
      const boxes = [...document.querySelectorAll<HTMLElement>("[data-box]")].filter((el) => el.checkVisibility({ opacityProperty: true })).map((el) => {
        const r = el.getBoundingClientRect();
        return { name: el.dataset.box!, x: r.x, y: r.y, w: r.width, h: r.height, font: parseFloat(getComputedStyle(el).fontSize), clipped: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1 };
      });
      console.log("MEASURE " + JSON.stringify(boxes));
      continueRender(h);
    })).catch(cancelRender);
  }, [frame]);
  return null;
}

function useFonts() {
  const [h] = useState(() => delayRender("fonts"));
  useEffect(() => { Promise.all([document.fonts.load(`700 40px ${SANS}`), document.fonts.load("400 40px Kalam")]).then(() => continueRender(h)).catch(cancelRender); }, [h]);
}

function Frame({ scene, film }: { scene: SceneData; film: FilmData }) {
  const f = useCurrentFrame(), beat = Math.max(0, scene.beats.findLastIndex((b) => f >= b.from)), show = useIn(0, 10);
  const stands = scene.standsFor && STANDS[scene.standsFor];
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 80, right: 80, top: 44, display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 28 }}>
        <div style={{ display: "flex", gap: 20, alignItems: "center", minHeight: 52 }}>
          {stands && <Box name="stands" style={{ background: stands.colour, color: C.white, fontWeight: 700, padding: "8px 20px", borderRadius: 8, whiteSpace: "nowrap" }}>{stands.label}</Box>}
          {scene.why && <Box name="why" style={{ color: C.soft }}>{scene.why}</Box>}
        </div>
        <Box name="status" style={{ color: C.soft, fontWeight: 600, whiteSpace: "nowrap" }}>{film.status === "test" ? "Test, not a finding" : "Experiment"} · {scene.model ?? film.model}</Box>
      </div>
      <div style={{ position: "absolute", left: 80, right: 80, top: 130, height: 720, opacity: show }}><SceneBody scene={scene} beat={beat} /></div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 200, background: C.ink, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Box name="caption" style={{ color: C.white, fontSize: 42, lineHeight: 1.3, textAlign: "center", maxWidth: 1560, textWrap: "balance" }}>{scene.say[beat]}</Box>
      </div>
      {scene.source && <Box name="source" style={{ position: "absolute", right: 80, bottom: 212, fontSize: 24, color: C.soft }}>{scene.source}</Box>}
    </AbsoluteFill>
  );
}

export function Film({ film, measure }: { film: FilmData; measure: boolean }) {
  useFonts();
  return (
    <AbsoluteFill style={{ background: C.table, color: C.ink, fontFamily: SANS }}>
      {film.scenes.map((s, i) => (
        <Sequence key={i} from={s.from} durationInFrames={s.frames}>
          <Frame scene={s} film={film} />
          {s.beats.map((b, j) => <Sequence key={j} from={b.from}><Audio src={staticFile(b.audio)} /></Sequence>)}
        </Sequence>
      ))}
      {measure && <Measure />}
    </AbsoluteFill>
  );
}

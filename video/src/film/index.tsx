import { Composition, registerRoot } from "remotion";
import type { Film as FilmData } from "../story.js";
import { FPS, HEIGHT, WIDTH } from "../story.js";
import { Film } from "./Film.js";

const none: FilmData = { id: "", title: "", status: "test", model: "", scenes: [], frames: 1 };

registerRoot(() => (
  <Composition id="film" component={Film} width={WIDTH} height={HEIGHT} fps={FPS} durationInFrames={1}
    defaultProps={{ film: none, measure: false }} calculateMetadata={({ props }) => ({ durationInFrames: props.film.frames })} />
));

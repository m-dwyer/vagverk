import { createMemo, createSignal, onSettled, Show, useContext } from 'solid-js';
import { CYCLE_POINTS, encodeCycles } from '../dsp/cycles.ts';
import { StudioContext } from '../state/studio.ts';

const SINE = Float64Array.from({ length: CYCLE_POINTS }, (_, i) =>
  Math.sin((2 * Math.PI * i) / CYCLE_POINTS),
);
// Room above and below a full-scale wave, so the line is not cut off at the edges.
const HEADROOM = 1.1;
const SMOOTH_RADIUS = 6;

interface Point {
  index: number;
  value: number;
}

interface Stroke {
  pointerId: number;
  points: Float64Array;
  last: Point;
}

function linePath(points: Float64Array): string {
  let path = '';
  for (let i = 0; i < points.length; i++) {
    path += `${i === 0 ? 'M' : 'L'}${i} ${(-points[i]!).toFixed(3)}`;
  }
  return path;
}

function smooth(points: Float64Array): Float64Array {
  const n = points.length;
  return points.map((_, i) => {
    let sum = 0;
    for (let k = -SMOOTH_RADIUS; k <= SMOOTH_RADIUS; k++) sum += points[(i + k + n) % n]!;
    return sum / (2 * SMOOTH_RADIUS + 1);
  });
}

export function DrawPad() {
  const studio = useContext(StudioContext);
  // Shown while drawing, as the stored wave is rescaled to full level.
  const [drawn, setDrawn] = createSignal<Float64Array | null>(null);
  const path = createMemo(() => linePath(drawn() ?? studio.ownPoints() ?? SINE));
  let pad!: SVGSVGElement;
  let stroke: Stroke | null = null;
  let frame = 0;

  function pointAt(e: PointerEvent): Point {
    const rect = pad.getBoundingClientRect();
    const index = Math.floor(((e.clientX - rect.left) / rect.width) * CYCLE_POINTS);
    const value = (0.5 - (e.clientY - rect.top) / rect.height) * 2 * HEADROOM;
    return {
      index: Math.min(CYCLE_POINTS - 1, Math.max(0, index)),
      value: Math.min(1, Math.max(-1, value)),
    };
  }

  function paint(points: Float64Array, from: Point, to: Point) {
    const span = to.index - from.index;
    const step = Math.sign(span);
    for (let index = from.index; ; index += step) {
      const t = span === 0 ? 1 : (index - from.index) / span;
      points[index] = from.value + (to.value - from.value) * t;
      if (index === to.index) break;
    }
  }

  function send() {
    frame = 0;
    if (!stroke) return;
    const text = encodeCycles([stroke.points]);
    if (text !== null) studio.previewOwn(text);
    setDrawn(stroke.points.slice());
  }

  function finish() {
    if (!stroke) return;
    cancelAnimationFrame(frame);
    send();
    stroke = null;
    setDrawn(null);
    studio.endGesture();
  }

  function replace(points: Float64Array) {
    const text = encodeCycles([points]);
    if (text !== null) studio.setOwn(text);
  }

  const current = () => studio.ownPoints() ?? SINE;

  onSettled(() => () => finish());

  return (
    <div class="panel">
      <Show when={studio.ownCount() > 1}>
        <p class="help">{`This wave moves through ${studio.ownCount()} waves. Drawing replaces them all with one.`}</p>
      </Show>
      <div data-tip="draw-pad">
        <svg
          class="draw-pad"
          viewBox={`0 ${-HEADROOM} ${CYCLE_POINTS} ${2 * HEADROOM}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="Drawn wave"
          ref={(el) => {
            pad = el;
          }}
          onPointerDown={(e) => {
            if (stroke || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const point = pointAt(e);
            stroke = { pointerId: e.pointerId, points: current().slice(), last: point };
            paint(stroke.points, point, point);
            frame = requestAnimationFrame(send);
          }}
          onPointerMove={(e) => {
            if (!stroke || stroke.pointerId !== e.pointerId) return;
            const point = pointAt(e);
            paint(stroke.points, stroke.last, point);
            stroke.last = point;
            if (!frame) frame = requestAnimationFrame(send);
          }}
          onPointerUp={(e) => {
            if (stroke?.pointerId === e.pointerId) finish();
          }}
          onPointerCancel={(e) => {
            if (stroke?.pointerId === e.pointerId) finish();
          }}
        >
          <line class="draw-centre" x1="0" y1="0" x2={CYCLE_POINTS} y2="0" />
          <path class="draw-line" d={path()} />
        </svg>
      </div>
      <p class="help">Drag across the pad to draw. With a keyboard, use Formula.</p>
      <div class="own-actions">
        <button
          type="button"
          class="button"
          data-tip="draw-smooth"
          onClick={() => replace(smooth(current()))}
        >
          Smooth
        </button>
        <button
          type="button"
          class="button"
          data-tip="draw-reverse"
          onClick={() => replace(current().slice().reverse())}
        >
          Reverse
        </button>
        <button
          type="button"
          class="button"
          data-tip="draw-flip"
          onClick={() => replace(current().map((v) => -v))}
        >
          Flip
        </button>
        <button
          type="button"
          class="button"
          data-tip="draw-current"
          onClick={() => studio.bakeSound()}
        >
          Start from the current sound
        </button>
        <button type="button" class="button" data-tip="draw-clear" onClick={() => replace(SINE)}>
          Clear
        </button>
      </div>
    </div>
  );
}

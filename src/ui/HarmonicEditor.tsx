import { createSignal, Repeat, useContext } from 'solid-js';
import { PIN_COUNT } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';

const DRAG_PX = 3;
const DOUBLE_CLICK_MS = 350;

interface Point {
  index: number;
  height: number;
}

interface Drag {
  pointerId: number;
  x: number;
  y: number;
  last: Point;
  moved: boolean;
  release: boolean;
}

export function HarmonicEditor() {
  const studio = useContext(StudioContext);
  const [current, setCurrent] = createSignal(0);
  let bars!: HTMLFieldSetElement;
  let drag: Drag | null = null;
  let lastClick: { index: number; time: number } | null = null;

  // Bar heights use the same square-root scale as the display: value = height².
  const heightOf = (index: number) => Math.sqrt(studio.harmonicLevels()[index] ?? 0);
  const pinned = (index: number) => (studio.active().pins[index] ?? null) !== null;
  const hasPins = () => studio.active().pins.some((pin) => pin !== null);

  function pointAt(e: PointerEvent): Point {
    const rect = bars.getBoundingClientRect();
    const index = Math.floor(((e.clientX - rect.left) / rect.width) * PIN_COUNT);
    const height = 1 - (e.clientY - rect.top) / rect.height;
    return {
      index: Math.min(PIN_COUNT - 1, Math.max(0, index)),
      height: Math.min(1, Math.max(0, height)),
    };
  }

  function paint(from: Point, to: Point) {
    const span = to.index - from.index;
    const step = Math.sign(span);
    for (let index = from.index; ; index += step) {
      const t = span === 0 ? 1 : (index - from.index) / span;
      const height = from.height + (to.height - from.height) * t;
      studio.previewPin(index + 1, height * height);
      if (index === to.index) break;
    }
  }

  function endDrag(e: PointerEvent, cancelled: boolean) {
    if (!drag || drag.pointerId !== e.pointerId) return;
    // A press that never moved is a click, which only acts once the pointer lifts.
    const clicked = !drag.moved && !cancelled;
    if (clicked && drag.release) studio.clearPin(drag.last.index + 1);
    else if (clicked) paint(drag.last, drag.last);
    lastClick = clicked && !drag.release ? { index: drag.last.index, time: e.timeStamp } : null;
    drag = null;
    studio.endGesture();
  }

  function focusBar(index: number) {
    const next = Math.min(PIN_COUNT - 1, Math.max(0, index));
    setCurrent(next);
    (bars.children[next] as HTMLElement | undefined)?.focus();
  }

  function nudge(index: number, delta: number) {
    const pin = studio.active().pins[index] ?? null;
    const height = pin === null ? heightOf(index) : Math.sqrt(pin);
    const next = Math.min(100, Math.max(0, Math.round(height * 100) + delta));
    studio.previewPin(index + 1, (next / 100) ** 2);
    studio.endGesture();
  }

  function onKeyDown(e: KeyboardEvent, index: number) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const size = e.shiftKey ? 1 : 5;
    if (e.key === 'ArrowLeft') focusBar(index - 1);
    else if (e.key === 'ArrowRight') focusBar(index + 1);
    else if (e.key === 'Home') focusBar(0);
    else if (e.key === 'End') focusBar(PIN_COUNT - 1);
    else if (e.key === 'ArrowUp') nudge(index, size);
    else if (e.key === 'ArrowDown') nudge(index, -size);
    else if (e.key === 'Delete' || e.key === 'Backspace') studio.clearPin(index + 1);
    else return;
    e.preventDefault();
  }

  return (
    <div class="panel">
      <div class="harmonics-display" data-tip="harmonics">
        <fieldset
          class="harmonics"
          aria-label="Harmonics"
          ref={(el) => {
            bars = el;
          }}
          onPointerDown={(e) => {
            if (drag || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const point = pointAt(e);
            drag = {
              pointerId: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              last: point,
              moved: false,
              release:
                lastClick?.index === point.index && e.timeStamp - lastClick.time <= DOUBLE_CLICK_MS,
            };
          }}
          onPointerMove={(e) => {
            if (!drag || drag.pointerId !== e.pointerId) return;
            if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_PX) return;
            drag.moved = true;
            const point = pointAt(e);
            paint(drag.last, point);
            drag.last = point;
          }}
          onPointerUp={(e) => endDrag(e, false)}
          onPointerCancel={(e) => endDrag(e, true)}
        >
          <Repeat count={PIN_COUNT}>
            {(i) => (
              <div
                class={['harmonic', { 'harmonic-pinned': pinned(i) }]}
                role="slider"
                aria-label={`Harmonic ${i + 1}`}
                aria-orientation="vertical"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(heightOf(i) * 100)}
                tabindex={current() === i ? 0 : -1}
                onFocus={() => setCurrent(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                <div class="harmonic-fill" style={{ height: `${heightOf(i) * 100}%` }} />
              </div>
            )}
          </Repeat>
        </fieldset>
      </div>
      <p class="help">Drag to set a harmonic. Double-click to release it.</p>
      <div>
        <button
          type="button"
          class="button"
          data-tip="harmonics-release"
          disabled={!hasPins()}
          onClick={() => studio.clearPins()}
        >
          Release all
        </button>
      </div>
    </div>
  );
}

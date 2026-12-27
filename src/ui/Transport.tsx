import { createMemo, For, Show, useContext } from 'solid-js';
import { displayNote } from '../model/pitch.ts';
import { StudioContext } from '../state/studio.ts';
import { Notice } from './Notice.tsx';
import { Range } from './Range.tsx';
import { NOTE_KEYS } from './shortcuts.ts';

const BLACK_KEYS = [1, 3, 6, 8, 10];
// For each semitone from C, the white key it is, or the one just below a black key.
const WHITE_INDEX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

function whiteIndex(semitone: number): number {
  return Math.floor(semitone / 12) * 7 + WHITE_INDEX[semitone % 12]!;
}

export function Transport() {
  const studio = useContext(StudioContext);
  let pressed: number | null = null;

  const hits = () => studio.mode() === 'hits';
  // A hit plays once, so the Play button never turns into Stop for it.
  const playing = () => !hits() && studio.sounding() !== null;

  const keys = createMemo(() => {
    const { midi } = hits() ? studio.shot() : studio.current().recipe;
    const base = midi - (midi % 12);
    return Array.from({ length: 25 }, (_, i) => base + i);
  });

  const press = (midi: number) => {
    pressed = midi;
    studio.strike(midi);
  };
  const release = (midi: number) => {
    if (pressed !== midi) return;
    pressed = null;
    studio.stop();
  };

  return (
    <div class="transport">
      <Notice />
      <button
        type="button"
        class={[
          'button',
          'play',
          { 'play-on': playing(), 'play-new': !studio.played() && !playing() },
        ]}
        data-tip={hits() ? 'play-hit' : 'play'}
        disabled={!studio.supported}
        onClick={() => studio.togglePlay()}
      >
        {playing() ? 'Stop' : 'Play'}
      </button>
      <div class="keyboard">
        <For each={keys()}>
          {(midi, index) => (
            <button
              type="button"
              class={[
                'key',
                {
                  'key-black': BLACK_KEYS.includes(midi % 12),
                  'key-on': studio.sounding() === midi,
                },
              ]}
              style={{ '--x': String(whiteIndex(index())) }}
              aria-label={displayNote(midi)}
              disabled={!studio.supported}
              onPointerDown={(e) => {
                if (e.button === 0) press(midi);
              }}
              onPointerUp={() => release(midi)}
              onPointerLeave={() => release(midi)}
              onPointerCancel={() => release(midi)}
              onKeyDown={(e) => {
                // Prevented already when this Space plays or stops instead.
                if (e.defaultPrevented || (e.key !== 'Enter' && e.key !== ' ')) return;
                e.preventDefault();
                if (!e.repeat) press(midi);
              }}
              onKeyUp={(e) => {
                if (e.key === 'Enter' || e.key === ' ') release(midi);
              }}
              onBlur={() => release(midi)}
              onContextMenu={(e) => e.preventDefault()}
            >
              <Show when={index() < NOTE_KEYS.length}>
                <span class="key-hint" aria-hidden="true">
                  {NOTE_KEYS[index()]?.toUpperCase()}
                </span>
              </Show>
              {midi % 12 === 0 ? displayNote(midi) : ''}
            </button>
          )}
        </For>
      </div>
      <div class="volume" data-tip="volume">
        <label for="volume">Volume</label>
        <Range
          id="volume"
          name="volume"
          min={0}
          max={1}
          step={0.01}
          value={studio.volume()}
          onInput={(v) => studio.setVolume(v)}
        />
        <Show when={studio.fx().on}>
          <span class="fx-mark">FX</span>
        </Show>
        <label class="check" for="auto-play" data-tip="auto-play">
          <input
            type="checkbox"
            id="auto-play"
            name="auto-play"
            checked={studio.autoPlay()}
            onChange={(e) => studio.setAutoPlay(e.currentTarget.checked)}
          />
          Auto-play
        </label>
      </div>
    </div>
  );
}

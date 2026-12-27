import { createMemo, For, useContext } from 'solid-js';
import { displayNote } from '../model/pitch.ts';
import { StudioContext } from '../state/studio.ts';

const BLACK_KEYS = [1, 3, 6, 8, 10];

export function Transport() {
  const studio = useContext(StudioContext);
  let pressed: number | null = null;

  const keys = createMemo(() => {
    const { midi } = studio.doc().recipe;
    const base = midi - (midi % 12);
    return Array.from({ length: 25 }, (_, i) => base + i);
  });

  const press = (midi: number) => {
    pressed = midi;
    studio.play(midi);
  };
  const release = (midi: number) => {
    if (pressed !== midi) return;
    pressed = null;
    studio.stop();
  };

  return (
    <div class="transport">
      <button
        type="button"
        class="button primary play"
        title="Play or stop (Space)"
        disabled={!studio.supported}
        onClick={() => {
          if (studio.sounding() === null) studio.play(studio.doc().recipe.midi);
          else studio.stop();
        }}
      >
        {studio.sounding() === null ? 'Play' : 'Stop'}
      </button>
      <div class="keyboard">
        <For each={keys()}>
          {(midi) => (
            <button
              type="button"
              class={[
                'key',
                {
                  'key-black': BLACK_KEYS.includes(midi % 12),
                  'key-on': studio.sounding() === midi,
                },
              ]}
              aria-label={displayNote(midi)}
              disabled={!studio.supported}
              onPointerDown={(e) => {
                if (e.button === 0) press(midi);
              }}
              onPointerUp={() => release(midi)}
              onPointerLeave={() => release(midi)}
              onPointerCancel={() => release(midi)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                if (!e.repeat) press(midi);
              }}
              onKeyUp={(e) => {
                if (e.key === 'Enter' || e.key === ' ') release(midi);
              }}
              onBlur={() => release(midi)}
              onContextMenu={(e) => e.preventDefault()}
            >
              {midi % 12 === 0 ? displayNote(midi) : ''}
            </button>
          )}
        </For>
      </div>
      <div class="volume">
        <label for="volume">Volume</label>
        <input
          class="range"
          type="range"
          id="volume"
          name="volume"
          min="0"
          max="1"
          step="0.01"
          value={studio.volume()}
          onInput={(e) => studio.setVolume(e.currentTarget.valueAsNumber)}
        />
      </div>
    </div>
  );
}

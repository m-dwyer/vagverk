import { For, Show, useContext } from 'solid-js';
import type { Morph, Path, WaveCount } from '../model/table.ts';
import { MORPHS, PATHS, WAVE_COUNTS } from '../model/table.ts';
import { StudioContext } from '../state/studio.ts';
import { formatParam } from './labels.ts';
import { Select } from './Pitch.tsx';
import { Range } from './Range.tsx';

const PATH_LABELS: Record<Path, string> = { forward: 'One way', return: 'There and back' };
const MORPH_LABELS: Record<Morph, string> = {
  sweep: 'Sweep the settings',
  blend: 'Blend the harmonics',
};
const WAVE_OPTIONS = WAVE_COUNTS.map((count) => ({ value: String(count), label: String(count) }));
const PATH_OPTIONS = PATHS.map((path) => ({ value: path, label: PATH_LABELS[path] }));

export function Movement() {
  const studio = useContext(StudioContext);

  return (
    <section class="section">
      <h2 class="section-title">Movement</h2>
      <Show
        when={studio.moving()}
        fallback={<p class="help">Raise Motion to turn this sound into a wavetable.</p>}
      >
        <div class="movement-fields">
          <Select
            id="table-waves"
            label="Waves"
            tip="waves"
            value={String(studio.current().table.waves)}
            options={WAVE_OPTIONS}
            onChange={(v) => studio.setTable({ waves: Number(v) as WaveCount })}
          />
          <Select
            id="table-path"
            label="Path"
            tip="path"
            value={studio.current().table.path}
            options={PATH_OPTIONS}
            onChange={(v) => studio.setTable({ path: v as Path })}
          />
          <fieldset class="group movement-morph">
            <legend class="legend">How it moves</legend>
            <div class="segmented">
              <For each={MORPHS}>
                {(morph) => (
                  <label class="option" for={`morph-${morph}`} data-tip={`morph-${morph}`}>
                    <input
                      class="visually-hidden"
                      type="radio"
                      id={`morph-${morph}`}
                      name="morph"
                      value={morph}
                      checked={studio.current().table.morph === morph}
                      onChange={() => studio.setTable({ morph })}
                    />
                    {MORPH_LABELS[morph]}
                  </label>
                )}
              </For>
            </div>
          </fieldset>
          <div class="param" data-tip="curve">
            <label for="table-curve">Curve</label>
            <span class="param-value">{formatParam('asym', studio.current().table.curve, 0)}</span>
            <Range
              class="param-range"
              id="table-curve"
              min={-1}
              max={1}
              step={0.01}
              value={studio.current().table.curve}
              origin={0.5}
              onInput={(v) => studio.previewCurve(v)}
              onChange={() => studio.endGesture()}
              onDblClick={() => {
                studio.previewCurve(0);
                studio.endGesture();
              }}
            />
          </div>
        </div>
        <div class="movement-actions">
          <button
            type="button"
            class="button"
            data-tip="swap-ends"
            onClick={() => studio.swapEnds()}
          >
            Swap start and end
          </button>
          <button
            type="button"
            class="button"
            data-tip="copy-end"
            onClick={() => studio.copyStartToEnd()}
          >
            Copy start to end
          </button>
          <button
            type="button"
            class="button"
            data-tip="auto-end"
            disabled={studio.current().table.end === null}
            onClick={() => studio.automaticEnd()}
          >
            Automatic end
          </button>
        </div>
      </Show>
    </section>
  );
}

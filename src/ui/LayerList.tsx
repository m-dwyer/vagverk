import { For, Show, useContext } from 'solid-js';
import type { LayerMode, SourceKind } from '../model/recipe.ts';
import { LAYER_MODES, MAX_LAYERS, SOURCE_KINDS, STANDARD_SOURCES } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';
import { formatParam, SOURCE_LABELS, usesRatio } from './labels.ts';
import { ParamSlider } from './ParamSlider.tsx';
import { Select } from './Pitch.tsx';
import { Range } from './Range.tsx';
import type { TipId } from './tips.ts';

const MODE_LABELS: Record<LayerMode, string> = {
  mix: 'Mix',
  ring: 'Ring',
  am: 'AM',
  fade: 'Crossfade',
};
const MODE_OPTIONS = LAYER_MODES.map((mode) => ({ value: mode, label: MODE_LABELS[mode] }));

type SliderKey = 'level' | 'colour' | 'ratio' | 'multiple' | 'phase';

const SLIDERS: readonly {
  key: SliderKey;
  label: string;
  min: number;
  max: number;
  step: number;
  readout: (value: number) => string;
  /** Left out for Colour, whose tip depends on the wave. */
  tip?: TipId;
}[] = [
  {
    key: 'level',
    label: 'Level',
    min: 0,
    max: 1,
    step: 0.01,
    readout: percent,
    tip: 'layer-level',
  },
  { key: 'colour', label: 'Colour', min: 0, max: 1, step: 0.01, readout: percent },
  {
    key: 'ratio',
    label: 'Ratio',
    min: 1,
    max: 16,
    step: 1,
    readout: (value) => formatParam('ratio', value, 0),
    tip: 'ratio',
  },
  {
    key: 'multiple',
    label: 'Harmonic',
    min: 1,
    max: 8,
    step: 1,
    readout: String,
    tip: 'layer-harmonic',
  },
  {
    key: 'phase',
    label: 'Phase',
    min: 0,
    max: 1,
    step: 0.01,
    readout: percent,
    tip: 'layer-phase',
  },
];

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function LayerList() {
  const studio = useContext(StudioContext);
  const layers = () => studio.active().layers;
  const full = () => layers().length >= MAX_LAYERS;
  const sourceOptions = (chosen: SourceKind) =>
    (studio.active().own === null && chosen !== 'own' ? STANDARD_SOURCES : SOURCE_KINDS).map(
      (kind) => ({
        value: kind,
        label: SOURCE_LABELS[kind],
      }),
    );

  return (
    <div class="layers">
      <fieldset class="layer">
        <legend class="visually-hidden">Base wave</legend>
        <div class="layer-head">
          <span class="layer-name">Base</span>
          <span>{SOURCE_LABELS[studio.active().source]}</span>
        </div>
        <div class="base-sliders">
          <ParamSlider id="colour" />
          <Show when={usesRatio(studio.active().source)}>
            <ParamSlider id="ratio" />
          </Show>
        </div>
      </fieldset>

      <For each={layers()} keyed={false}>
        {(layer, i) => (
          <fieldset class="layer">
            <legend class="visually-hidden">{`Layer ${i + 1}`}</legend>
            <div class="layer-head">
              <label class="check" for={`layer-${i}-on`} data-tip="layer-on">
                <input
                  type="checkbox"
                  id={`layer-${i}-on`}
                  name={`layer-${i}-on`}
                  checked={layer().on}
                  onChange={(e) => studio.setLayer(i, { on: e.currentTarget.checked })}
                />
                On
              </label>
              <Select
                id={`layer-${i}-source`}
                label="Wave"
                tip="layer-wave"
                value={layer().source}
                options={sourceOptions(layer().source)}
                onChange={(v) => studio.setLayer(i, { source: v as SourceKind })}
              />
              <Select
                id={`layer-${i}-mode`}
                label="Mode"
                tip="layer-mode"
                value={layer().mode}
                options={MODE_OPTIONS}
                onChange={(v) => studio.setLayer(i, { mode: v as LayerMode })}
              />
              <button
                type="button"
                class="button layer-remove"
                data-tip="layer-remove"
                aria-label={`Remove layer ${i + 1}`}
                onClick={() => studio.removeLayer(i)}
              >
                Remove
              </button>
            </div>
            <div class="layer-sliders">
              <For each={SLIDERS}>
                {(slider) => (
                  <Show when={slider.key !== 'ratio' || usesRatio(layer().source)}>
                    <div class="param" data-tip={slider.tip ?? `colour-${layer().source}`}>
                      <label for={`layer-${i}-${slider.key}`}>
                        {slider.key === 'colour' &&
                        layer().source === 'own' &&
                        studio.ownCount() > 1
                          ? 'Position'
                          : slider.label}
                      </label>
                      <span class="param-value">{slider.readout(layer()[slider.key])}</span>
                      <Range
                        class="param-range"
                        id={`layer-${i}-${slider.key}`}
                        name={`layer-${i}-${slider.key}`}
                        min={slider.min}
                        max={slider.max}
                        step={slider.step}
                        value={layer()[slider.key]}
                        onInput={(v) => studio.previewLayer(i, { [slider.key]: v })}
                        onChange={() => studio.endGesture()}
                      />
                    </div>
                  </Show>
                )}
              </For>
            </div>
          </fieldset>
        )}
      </For>

      <div class="layer-add">
        <button
          type="button"
          class="button"
          data-tip="layer-add"
          disabled={full()}
          onClick={() => studio.addLayer()}
        >
          Add layer
        </button>
        <Show when={full()}>
          <p class="help">Three layers is the maximum</p>
        </Show>
      </div>
    </div>
  );
}

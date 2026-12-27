import { Show, useContext } from 'solid-js';
import type { FxEffect } from '../audio/fx.ts';
import { StudioContext } from '../state/studio.ts';
import { FX_EFFECT_LABELS, formatHz } from './labels.ts';
import { Select } from './Pitch.tsx';
import { Range } from './Range.tsx';
import type { TipId } from './tips.ts';

const EFFECT_OPTIONS = Object.entries(FX_EFFECT_LABELS).map(([value, label]) => ({
  value,
  label,
}));

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function FxSlider(props: {
  field: 'cutoff' | 'reso' | 'amount';
  label: string;
  readout: string;
  tip: TipId;
}) {
  const studio = useContext(StudioContext);

  return (
    <div class="param" data-tip={props.tip}>
      <label for={`fx-${props.field}`}>{props.label}</label>
      <span class="param-value">{props.readout}</span>
      <Range
        class="param-range"
        id={`fx-${props.field}`}
        min={0}
        max={1}
        step={0.01}
        value={studio.fx()[props.field]}
        onInput={(v) => studio.setFx({ [props.field]: v })}
      />
    </div>
  );
}

export function PreviewFx() {
  const studio = useContext(StudioContext);

  return (
    <div class="panel">
      <label class="check" for="fx-on" data-tip="fx-on">
        <input
          type="checkbox"
          id="fx-on"
          name="fx-on"
          aria-describedby="fx-help"
          checked={studio.fx().on}
          onChange={(e) => studio.setFx({ on: e.currentTarget.checked })}
        />
        Preview through effects
      </label>
      <Show when={studio.fx().on}>
        <div class="base-sliders">
          <FxSlider
            field="cutoff"
            label="Low-pass"
            tip="fx-cutoff"
            readout={formatHz(40 * 2 ** (9 * studio.fx().cutoff))}
          />
          <FxSlider
            field="reso"
            label="Resonance"
            tip="fx-reso"
            readout={percent(studio.fx().reso)}
          />
          <Select
            id="fx-effect"
            label="Effect"
            tip="fx-effect"
            value={studio.fx().effect}
            options={EFFECT_OPTIONS}
            onChange={(v) => studio.setFx({ effect: v as FxEffect })}
          />
          <FxSlider
            field="amount"
            label="Amount"
            tip="fx-amount"
            readout={percent(studio.fx().amount)}
          />
        </div>
      </Show>
      <p class="help" id="fx-help">
        Approximate, and only for listening. Exports stay clean.
      </p>
    </div>
  );
}

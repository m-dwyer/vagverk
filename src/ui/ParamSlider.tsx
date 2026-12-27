import { useContext } from 'solid-js';
import { midiToHz } from '../model/pitch.ts';
import type { ParamId } from '../model/recipe.ts';
import { PARAM_SPECS, resolveParams } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';
import { formatParam, PARAM_LABELS } from './labels.ts';
import { Range } from './Range.tsx';
import type { TipId } from './tips.ts';

export function LockButton(props: { label: string; locked: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      class={['lock', { 'lock-on': props.locked }]}
      aria-label={props.label}
      data-tip="lock"
      aria-pressed={props.locked ? 'true' : 'false'}
      onClick={() => props.onToggle()}
    >
      <span class="lock-face">
        <svg class="lock-icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d={props.locked ? 'M5 7V5a3 3 0 0 1 6 0v2' : 'M5 7V4a3 3 0 0 1 6 0'} fill="none" />
          <rect class="lock-body" x="3" y="7" width="10" height="7" />
        </svg>
      </span>
    </button>
  );
}

export function ParamSlider(props: { id: ParamId }) {
  const studio = useContext(StudioContext);
  const value = () => studio.active().params[props.id];
  const label = () =>
    props.id === 'colour' && studio.active().source === 'own' && studio.ownCount() > 1
      ? 'Position'
      : PARAM_LABELS[props.id];
  const tip = (): TipId => (props.id === 'colour' ? `colour-${studio.active().source}` : props.id);

  const readout = () => {
    const recipe = studio.active();
    const hz = midiToHz(recipe.midi);
    const own = recipe.params[props.id];
    const result = resolveParams(recipe)[props.id];
    const text = formatParam(props.id, own, hz);
    return Math.abs(result - own) > 0.005 ? `${text} → ${formatParam(props.id, result, hz)}` : text;
  };

  return (
    <div class="param param-lockable" data-tip={tip()}>
      <label for={`param-${props.id}`}>{label()}</label>
      <span class="param-value">{readout()}</span>
      <Range
        class="param-range"
        id={`param-${props.id}`}
        name={`param-${props.id}`}
        min={PARAM_SPECS[props.id].min}
        max={PARAM_SPECS[props.id].max}
        step={PARAM_SPECS[props.id].integer ? 1 : 0.01}
        value={value()}
        origin={PARAM_SPECS[props.id].min < 0 ? 0.5 : 0}
        onInput={(v) => studio.previewParam(props.id, v)}
        onChange={() => studio.endGesture()}
        onDblClick={() => studio.resetParam(props.id)}
      />
      <LockButton
        label={`Lock ${label()}`}
        locked={studio.isLocked(props.id)}
        onToggle={() => studio.toggleLock(props.id)}
      />
    </div>
  );
}

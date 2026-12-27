import { Show, useContext } from 'solid-js';
import type { ChordId, Stack } from '../model/stack.ts';
import { CHORD_IDS, LOOP_SECONDS, SWEEPS } from '../model/stack.ts';
import { StudioContext } from '../state/studio.ts';
import { CHORD_LABELS } from './labels.ts';
import { Select } from './Pitch.tsx';
import { Range } from './Range.tsx';

const CHORD_OPTIONS = CHORD_IDS.map((id) => ({ value: id, label: CHORD_LABELS[id] }));
const SECONDS_OPTIONS = LOOP_SECONDS.map((n) => ({ value: String(n), label: `${n} s` }));
const SWEEPS_OPTIONS = SWEEPS.map((n) => ({ value: String(n), label: `${n} per loop` }));

export function ChordSelect(props: { id: string }) {
  const studio = useContext(StudioContext);

  return (
    <Select
      id={props.id}
      label="Chord"
      tip="chord"
      value={studio.current().stack.chord}
      options={CHORD_OPTIONS}
      onChange={(v) => studio.setStack({ chord: v as ChordId })}
    />
  );
}

export function LengthSelect(props: { id: string }) {
  const studio = useContext(StudioContext);

  return (
    <Select
      id={props.id}
      label="Length"
      tip="length"
      value={String(studio.current().stack.seconds)}
      options={SECONDS_OPTIONS}
      onChange={(v) => studio.setStack({ seconds: Number(v) as Stack['seconds'] })}
    />
  );
}

export function SweepsSelect(props: { id: string }) {
  const studio = useContext(StudioContext);

  return (
    <Select
      id={props.id}
      label="Sweeps"
      tip="sweeps"
      value={String(studio.current().stack.sweeps)}
      options={SWEEPS_OPTIONS}
      onChange={(v) => studio.setStack({ sweeps: Number(v) as Stack['sweeps'] })}
    />
  );
}

type SliderKey = 'voices' | 'detune' | 'width' | 'wander';

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function StackSlider(props: {
  field: SliderKey;
  label: string;
  min: number;
  max: number;
  step: number;
  readout: string;
}) {
  const studio = useContext(StudioContext);

  return (
    <div class="param" data-tip={props.field}>
      <label for={`stack-${props.field}`}>{props.label}</label>
      <span class="param-value">{props.readout}</span>
      <Range
        class="param-range"
        id={`stack-${props.field}`}
        min={props.min}
        max={props.max}
        step={props.step}
        value={studio.current().stack[props.field]}
        onInput={(v) => studio.previewStack({ [props.field]: v })}
        onChange={() => studio.endGesture()}
      />
    </div>
  );
}

export function StackSection() {
  const studio = useContext(StudioContext);

  return (
    <section class="section">
      <h2 class="section-title">Stack</h2>
      <Show when={!studio.stacked()}>
        <p class="help">Raise Thick, or choose a chord, to turn this sound into a loop.</p>
      </Show>
      {/* The chord select stays mounted, so choosing a chord does not drop its focus. */}
      <div class="base-sliders">
        <ChordSelect id="deep-chord" />
        <Show when={studio.stacked()}>
          <LengthSelect id="deep-seconds" />
          <Show when={studio.moving()}>
            <SweepsSelect id="deep-sweeps" />
          </Show>
        </Show>
      </div>
      <Show when={studio.stacked()}>
        <div class="base-sliders">
          <StackSlider
            field="voices"
            label="Voices"
            min={1}
            max={9}
            step={1}
            readout={String(studio.current().stack.voices)}
          />
          <StackSlider
            field="detune"
            label="Detune"
            min={0}
            max={1}
            step={0.01}
            readout={`${Math.round(60 * studio.current().stack.detune)} cents`}
          />
          <StackSlider
            field="width"
            label="Width"
            min={0}
            max={1}
            step={0.01}
            readout={percent(studio.current().stack.width)}
          />
          <StackSlider
            field="wander"
            label="Wander"
            min={0}
            max={1}
            step={0.01}
            readout={percent(studio.current().stack.wander)}
          />
        </div>
      </Show>
    </section>
  );
}

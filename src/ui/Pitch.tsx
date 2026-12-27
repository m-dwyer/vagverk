import { createEffect, For, useContext } from 'solid-js';
import { NOTE_NAMES } from '../model/pitch.ts';
import { MIDI_MAX } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';

export function Select(props: {
  id: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string; disabled?: boolean }[];
  onChange: (value: string) => void;
  describedby?: string;
}) {
  let select!: HTMLSelectElement;

  // Applied from an effect so the options exist before the value is set.
  createEffect(
    () => props.value,
    (value) => {
      select.value = value;
    },
  );

  return (
    <div class="field">
      <label for={props.id}>{props.label}</label>
      <select
        class="select"
        id={props.id}
        name={props.id}
        aria-describedby={props.describedby}
        ref={(el) => {
          select = el;
        }}
        onChange={(e) => props.onChange(e.currentTarget.value)}
      >
        <For each={props.options} keyed={false}>
          {(option) => (
            <option value={option().value} disabled={option().disabled === true}>
              {option().label}
            </option>
          )}
        </For>
      </select>
    </div>
  );
}

const OCTAVES = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n) }));

export function Pitch() {
  const studio = useContext(StudioContext);
  const key = () => studio.doc().recipe.midi % 12;
  const octave = () => Math.floor(studio.doc().recipe.midi / 12);

  const keys = () =>
    NOTE_NAMES.map((name, index) => ({
      value: String(index),
      label: name.replace('s', '♯'),
      disabled: octave() * 12 + index > MIDI_MAX,
    }));

  return (
    <div class="panel">
      <div class="fields">
        <Select
          id="pitch-key"
          label="Key"
          value={String(key())}
          options={keys()}
          describedby="pitch-help"
          onChange={(value) => studio.setMidi(octave() * 12 + Number(value))}
        />
        <Select
          id="pitch-octave"
          label="Octave"
          value={String(octave())}
          options={OCTAVES}
          describedby="pitch-help"
          onChange={(value) => studio.setMidi(Number(value) * 12 + key())}
        />
      </div>
      <p class="help" id="pitch-help">
        Keep C so the device keyboard plays the note you press. Choose another key to make the
        default trig sound in that key.
      </p>
    </div>
  );
}

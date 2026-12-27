import { createEffect, For, useContext } from 'solid-js';
import { NOTE_NAMES } from '../model/pitch.ts';
import { MIDI_MAX } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';
import type { TipId } from './tips.ts';

export function Select(props: {
  id: string;
  label: string;
  tip?: TipId;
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
    <div class="field" data-tip={props.tip}>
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

// The range of a hit's note.
const HIT_MIDI_MIN = 24;
const HIT_MIDI_MAX = 84;
const HIT_OCTAVES = OCTAVES.slice(1);

export function Pitch() {
  const studio = useContext(StudioContext);
  const hits = () => studio.mode() === 'hits';
  const midi = () => (hits() ? studio.shot().midi : studio.current().recipe.midi);
  const key = () => midi() % 12;
  const octave = () => Math.floor(midi() / 12);

  const keys = () =>
    NOTE_NAMES.map((name, index) => ({
      value: String(index),
      label: name.replace('s', '♯'),
      disabled: octave() * 12 + index > (hits() ? HIT_MIDI_MAX : MIDI_MAX),
    }));

  const setMidi = (value: number) => {
    if (!hits()) studio.setMidi(value);
    else studio.setShot({ midi: Math.min(HIT_MIDI_MAX, Math.max(HIT_MIDI_MIN, value)) });
  };

  return (
    <div class="panel">
      <div class="fields">
        <Select
          id="pitch-key"
          label="Key"
          tip="key"
          value={String(key())}
          options={keys()}
          describedby="pitch-help"
          onChange={(value) => setMidi(octave() * 12 + Number(value))}
        />
        <Select
          id="pitch-octave"
          label="Octave"
          tip="octave"
          value={String(octave())}
          options={hits() ? HIT_OCTAVES : OCTAVES}
          describedby="pitch-help"
          onChange={(value) => setMidi(Number(value) * 12 + key())}
        />
      </div>
      <p class="help" id="pitch-help">
        {hits()
          ? 'The note the hit settles on.'
          : 'Keep C so the device keyboard plays the note you press. Choose another key to make the default trig sound in that key.'}
      </p>
    </div>
  );
}

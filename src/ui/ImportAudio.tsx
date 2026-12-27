import { createSignal, For, onSettled, Show, useContext } from 'solid-js';
import { encodeCycles } from '../dsp/cycles.ts';
import { detectPitch, extractCycles, trimSilence } from '../dsp/import.ts';
import { displayNote, midiToHz } from '../model/pitch.ts';
import { StudioContext } from '../state/studio.ts';
import { Select } from './Pitch.tsx';
import { Range } from './Range.tsx';
import type { TipId } from './tips.ts';

const MAX_BYTES = 200 * 1024 * 1024;
const MAX_SECONDS = 60;
const DECODE_RATE = 48000;
const FALLBACK_MIDI = 36;
const WAVES = 32;
const MIN_SPAN = 0.01;
const COLUMNS = 300;
const SEMITONES = Array.from({ length: 25 }, (_, i) => i - 12);

interface Loaded {
  name: string;
  seconds: number;
  long: boolean;
  midi: number;
  heard: string;
  overview: string;
}

function mixToMono(buffer: AudioBuffer): Float32Array {
  const length = Math.min(buffer.length, Math.round(MAX_SECONDS * buffer.sampleRate));
  const out = new Float32Array(length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) out[i] = out[i]! + data[i]! / buffer.numberOfChannels;
  }
  return out;
}

function overviewPath(x: Float32Array): string {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]!));
  if (peak === 0) return '';
  let path = '';
  for (let column = 0; column < COLUMNS; column++) {
    const from = Math.floor((column * x.length) / COLUMNS);
    const to = Math.floor(((column + 1) * x.length) / COLUMNS);
    let low = 0;
    let high = 0;
    for (let i = from; i < to; i++) {
      low = Math.min(low, x[i]!);
      high = Math.max(high, x[i]!);
    }
    const top = 24 - (high / peak) * 23;
    const bottom = 24 - (low / peak) * 23;
    path += `M${column + 0.5} ${top.toFixed(1)}V${Math.max(bottom, top + 0.5).toFixed(1)}`;
  }
  return path;
}

export function ImportAudio() {
  const studio = useContext(StudioContext);
  const [file, setFile] = createSignal<Loaded | null>(null);
  const [listening, setListening] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [from, setFrom] = createSignal(0);
  const [to, setTo] = createSignal(1);
  const [semitones, setSemitones] = createSignal(0);
  const [wavetable, setWavetable] = createSignal(false);
  // Kept beside the signals, which still hold the old values right after a write.
  const choice = { hz: 0, from: 0, to: 1, semitones: 0, table: false };
  let samples: Float32Array | null = null;
  let wantMotion = false;
  let token = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let open = false;

  function end() {
    if (!open) return;
    open = false;
    studio.endGesture();
  }

  function apply(): boolean {
    if (!samples) return false;
    // The panel stays mounted when hidden; a late result must not switch the wave back.
    if (studio.active().source !== 'own') return true;
    const cycles = extractCycles(samples, DECODE_RATE, {
      hz: choice.hz * 2 ** (choice.semitones / 12),
      from: choice.from,
      to: choice.to,
      count: choice.table ? WAVES : 1,
    });
    const own = encodeCycles(cycles);
    if (own === null) return false;
    studio.previewOwn(own);
    open = true;
    if (wantMotion && studio.current().table.motion === 0) studio.previewMotion(1);
    wantMotion = false;
    return true;
  }

  // `settle` ends the undo step, so a whole slider drag counts as one.
  function schedule(settle: boolean) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      setError(apply() ? null : 'That part is silent.');
      if (settle) end();
    }, 0);
  }

  function drop() {
    token++;
    clearTimeout(timer);
    timer = undefined;
    samples = null;
    end();
  }

  async function load(chosen: File) {
    drop();
    const current = token;
    setFile(null);
    setError(null);
    setListening(false);
    if (chosen.size > MAX_BYTES) {
      setError('That file is over 200 MB.');
      return;
    }
    setListening(true);
    let buffer: AudioBuffer;
    try {
      const bytes = await chosen.arrayBuffer();
      buffer = await new OfflineAudioContext(1, 1, DECODE_RATE).decodeAudioData(bytes);
    } catch {
      if (current !== token) return;
      setListening(false);
      setError("Couldn't read that file as audio.");
      return;
    }
    if (current !== token) return;
    timer = setTimeout(() => {
      timer = undefined;
      const mono = mixToMono(buffer);
      const overview = overviewPath(mono);
      setListening(false);
      if (overview === '') {
        setError('That file is silent.');
        return;
      }
      samples = mono;
      const pitch = detectPitch(mono, DECODE_RATE);
      const trimmed = trimSilence(mono);
      choice.hz = pitch ? pitch.hz : midiToHz(FALLBACK_MIDI);
      choice.from = Math.min(trimmed.from, 1 - MIN_SPAN);
      choice.to = Math.max(trimmed.to, choice.from + MIN_SPAN);
      choice.semitones = 0;
      wantMotion = choice.table;
      const midi = pitch ? Math.round(69 + 12 * Math.log2(pitch.hz / 440)) : FALLBACK_MIDI;
      setFrom(choice.from);
      setTo(choice.to);
      setSemitones(0);
      setFile({
        name: chosen.name,
        seconds: buffer.duration,
        long: buffer.duration > MAX_SECONDS,
        midi,
        heard: pitch
          ? `Sounds like ${displayNote(midi)}, ${pitch.hz.toFixed(1)} Hz`
          : `No clear pitch. Using ${displayNote(FALLBACK_MIDI)}.`,
        overview,
      });
      if (!apply()) setError('That file is silent.');
      end();
    }, 0);
  }

  function moveFrom(value: number) {
    choice.from = value;
    choice.to = Math.max(choice.to, value + MIN_SPAN);
    setFrom(choice.from);
    setTo(choice.to);
    schedule(false);
  }

  function moveTo(value: number) {
    choice.to = value;
    choice.from = Math.min(choice.from, value - MIN_SPAN);
    setFrom(choice.from);
    setTo(choice.to);
    schedule(false);
  }

  function chooseTable(table: boolean) {
    choice.table = table;
    wantMotion = table;
    setWavetable(table);
    schedule(true);
  }

  const noteOptions = () => {
    const midi = file()?.midi ?? FALLBACK_MIDI;
    return SEMITONES.map((n) => ({
      value: String(n),
      label: `${displayNote(midi + n)} (${n > 0 ? `+${n}` : n})`,
    }));
  };

  onSettled(() => () => drop());

  return (
    <div class="panel">
      <fieldset
        class="group own-drop"
        aria-label="Audio file"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const dropped = e.dataTransfer?.files[0];
          if (dropped) void load(dropped);
        }}
      >
        <span>Drop audio here, or</span>
        <label class="button own-file" for="own-file" data-tip="choose-file">
          <input
            class="visually-hidden"
            type="file"
            id="own-file"
            name="own-file"
            accept="audio/*"
            aria-describedby="own-import-help"
            onChange={(e) => {
              const chosen = e.currentTarget.files?.[0];
              // Cleared so that the same file can be chosen again.
              e.currentTarget.value = '';
              if (chosen) void load(chosen);
            }}
          />
          Choose file
        </label>
      </fieldset>
      <p class="help" id="own-import-help">
        Your audio stays in this browser.
      </p>
      <div role="status">
        <Show when={listening()}>
          <p class="help">Listening…</p>
        </Show>
        <Show when={error()}>{(message) => <p class="own-error">{message()}</p>}</Show>
      </div>
      <Show when={file()}>
        {(loaded) => (
          <>
            <p class="own-name">{`${loaded().name} · ${loaded().seconds.toFixed(1)} s`}</p>
            <Show when={loaded().long}>
              <p class="help">Only the first 60 seconds are used.</p>
            </Show>
            <p class="help">{loaded().heard}</p>
            <svg
              class="own-overview"
              viewBox={`0 0 ${COLUMNS} 48`}
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <rect
                class="own-selection"
                x={from() * COLUMNS}
                y="0"
                width={(to() - from()) * COLUMNS}
                height="48"
              />
              <path d={loaded().overview} />
            </svg>
            <div class="fields">
              <For
                each={[
                  {
                    id: 'own-from',
                    label: 'From',
                    min: 0,
                    max: 1 - MIN_SPAN,
                    tip: 'own-range-from' satisfies TipId,
                  },
                  {
                    id: 'own-to',
                    label: 'To',
                    min: MIN_SPAN,
                    max: 1,
                    tip: 'own-range-to' satisfies TipId,
                  },
                ]}
              >
                {(slider) => {
                  const value = () => (slider.id === 'own-from' ? from() : to());
                  return (
                    <div class="field" data-tip={slider.tip}>
                      <label for={slider.id}>
                        {slider.label}{' '}
                        <span class="help">
                          {`${(value() * Math.min(loaded().seconds, MAX_SECONDS)).toFixed(2)} s`}
                        </span>
                      </label>
                      <Range
                        id={slider.id}
                        min={slider.min}
                        max={slider.max}
                        step={0.001}
                        value={value()}
                        onInput={(v) => (slider.id === 'own-from' ? moveFrom(v) : moveTo(v))}
                        onChange={() => schedule(true)}
                      />
                    </div>
                  );
                }}
              </For>
            </div>
            <Select
              id="own-note"
              label="Note"
              tip="own-note"
              value={String(semitones())}
              options={noteOptions()}
              onChange={(value) => {
                choice.semitones = Number(value);
                setSemitones(choice.semitones);
                schedule(true);
              }}
            />
          </>
        )}
      </Show>
      <fieldset class="group">
        <legend class="visually-hidden">Import as</legend>
        <div class="segmented">
          <For each={[false, true]}>
            {(table) => (
              <label
                class="option"
                for={table ? 'own-table' : 'own-single'}
                data-tip={table ? 'own-table' : 'own-single'}
              >
                <input
                  class="visually-hidden"
                  type="radio"
                  id={table ? 'own-table' : 'own-single'}
                  name="own-import-as"
                  checked={wavetable() === table}
                  onChange={() => chooseTable(table)}
                />
                {table ? 'Wavetable' : 'Single wave'}
              </label>
            )}
          </For>
        </div>
      </fieldset>
    </div>
  );
}

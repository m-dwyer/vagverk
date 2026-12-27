import { For, Show, useContext } from 'solid-js';
import type { ExportFormat, Target } from '../export/targets.ts';
import { formatSummary, TARGETS } from '../export/targets.ts';
import type { ExportChoice } from '../state/studio.ts';
import { StudioContext } from '../state/studio.ts';
import { Select } from './Pitch.tsx';

const CHOICES: readonly { id: ExportChoice; label: string }[] = [
  { id: 'digitakt2', label: 'Digitakt II' },
  { id: 'tonverk', label: 'Tonverk' },
  { id: 'both', label: 'Both' },
  { id: 'custom', label: 'Custom' },
];

const SAMPLE_RATES = [
  { value: '44100', label: '44.1 kHz' },
  { value: '48000', label: '48 kHz' },
  { value: '96000', label: '96 kHz' },
];
const BIT_DEPTHS = [
  { value: 'pcm16', label: '16-bit' },
  { value: 'pcm24', label: '24-bit' },
  { value: 'float32', label: '32-bit float' },
];
const CHANNELS = [
  { value: '1', label: 'Mono' },
  { value: '2', label: 'Stereo' },
];
const LEVELS = [
  { value: 'matched', label: 'Matched loudness' },
  { value: 'peak', label: 'As loud as possible' },
];

export function ExportPanel() {
  const studio = useContext(StudioContext);

  const targets = (): readonly Target[] => {
    const choice = studio.exportChoice();
    if (choice === 'custom') return [];
    return choice === 'both' ? [TARGETS.digitakt2, TARGETS.tonverk] : [TARGETS[choice]];
  };
  const fileName = () =>
    studio.exportChoice() === 'both' ? `vagverk_${studio.stem()}.zip` : `${studio.stem()}.wav`;
  const update = (change: Partial<ExportFormat>) =>
    studio.setCustomFormat({ ...studio.customFormat(), ...change });

  return (
    <div class="panel">
      <fieldset class="group">
        <legend class="legend">Export for</legend>
        <div class="segmented">
          <For each={CHOICES}>
            {(choice) => (
              <label class="option" for={`export-${choice.id}`}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`export-${choice.id}`}
                  name="export-choice"
                  value={choice.id}
                  checked={studio.exportChoice() === choice.id}
                  onChange={() => studio.setExportChoice(choice.id)}
                />
                {choice.label}
              </label>
            )}
          </For>
        </div>
      </fieldset>

      <p class="file-name">{fileName()}</p>

      <For each={targets()}>
        {(target) => (
          <p class="help">
            <Show when={studio.exportChoice() === 'both'}>{target.label}: </Show>
            {formatSummary(target.format)}
          </p>
        )}
      </For>

      <Show when={studio.exportChoice() === 'custom'}>
        <p class="help">{formatSummary(studio.customFormat())}</p>
        <div class="fields">
          <Select
            id="custom-rate"
            label="Sample rate"
            value={String(studio.customFormat().sampleRate)}
            options={SAMPLE_RATES}
            onChange={(v) => update({ sampleRate: Number(v) as ExportFormat['sampleRate'] })}
          />
          <Select
            id="custom-depth"
            label="Bit depth"
            value={studio.customFormat().format}
            options={BIT_DEPTHS}
            onChange={(v) => update({ format: v as ExportFormat['format'] })}
          />
          <Select
            id="custom-channels"
            label="Channels"
            value={String(studio.customFormat().channels)}
            options={CHANNELS}
            onChange={(v) => update({ channels: v === '2' ? 2 : 1 })}
          />
          <Select
            id="custom-level"
            label="Level"
            value={studio.customFormat().level}
            options={LEVELS}
            onChange={(v) => update({ level: v as ExportFormat['level'] })}
          />
        </div>
        <label class="check" for="custom-loop">
          <input
            type="checkbox"
            id="custom-loop"
            name="custom-loop"
            checked={studio.customFormat().loopChunk}
            onChange={(e) => update({ loopChunk: e.currentTarget.checked })}
          />
          Include loop points in the file
        </label>
      </Show>

      <button type="button" class="button primary large" onClick={() => studio.exportNow()}>
        {studio.exportChoice() === 'both' ? 'Export both as ZIP' : 'Export WAV'}
      </button>

      <For each={targets()}>
        {(target) => (
          <div class="setup">
            <Show when={studio.exportChoice() === 'both'}>
              <h2 class="setup-title">{target.label}</h2>
            </Show>
            <ol class="steps">
              <For each={target.setup}>{(step) => <li>{step}</li>}</For>
            </ol>
          </div>
        )}
      </For>
    </div>
  );
}

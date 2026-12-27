import { createEffect, For, Show, useContext } from 'solid-js';
import type { WaveSize } from '../export/table.ts';
import { WAVE_SIZES } from '../export/table.ts';
import type { ExportFormat } from '../export/targets.ts';
import { TARGETS } from '../export/targets.ts';
import type { ExportChoice } from '../state/studio.ts';
import { StudioContext } from '../state/studio.ts';
import { Select } from './Pitch.tsx';
import { revealAbove } from './scroll.ts';
import type { TipId } from './tips.ts';

const CHOICES: readonly { id: ExportChoice; label: string; tip: TipId }[] = [
  { id: 'digitakt2', label: 'Digitakt II', tip: 'export-digitakt2' },
  { id: 'tonverk', label: 'Tonverk', tip: 'export-tonverk' },
  { id: 'both', label: 'Both', tip: 'export-both' },
  { id: 'custom', label: 'Custom', tip: 'export-custom' },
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

  const targets = (): readonly ('digitakt2' | 'tonverk')[] => {
    const choice = studio.exportChoice();
    if (choice === 'custom') return [];
    return choice === 'both' ? ['digitakt2', 'tonverk'] : [choice];
  };
  // Stacked loops and octave sets are not wavetables, so the table options do not apply.
  // A hit is one mono sample: no table, octave set or loop points.
  const hits = () => studio.mode() === 'hits';
  const tableChoices = () => {
    if (hits()) return false;
    const choice = studio.exportChoice();
    if (!studio.moving() || studio.stacked() || choice === 'digitakt2') return false;
    return !(choice === 'tonverk' && studio.octaveSet());
  };
  // The store raises a larger size back to 512 while stepping, so those cannot be picked.
  const waveSizes = () =>
    WAVE_SIZES.map((size) => ({
      value: String(size),
      label: String(size),
      disabled: studio.tableOptions().stepped && size > 512,
    }));
  const update = (change: Partial<ExportFormat>) =>
    studio.setCustomFormat({ ...studio.customFormat(), ...change });

  let confirmation: HTMLDivElement | undefined;
  createEffect(
    () => studio.exported(),
    (name) => {
      if (!name) return;
      const frame = requestAnimationFrame(() => {
        if (confirmation) revealAbove(confirmation);
      });
      return () => cancelAnimationFrame(frame);
    },
  );

  return (
    <section class="panel" id="export-panel" aria-label="Export" tabindex="-1">
      <fieldset class="group">
        <legend class="legend">Export for</legend>
        <div class="segmented">
          <For each={CHOICES}>
            {(choice) => (
              <label class="option" for={`export-${choice.id}`} data-tip={choice.tip}>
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

      <div class="file-row">
        <p class="file-name">{studio.fileName()}</p>
        <button
          type="button"
          class="button copy-link"
          data-tip="copy-link"
          onClick={() => studio.copyLink()}
        >
          Copy link
        </button>
      </div>

      <For each={studio.exportSummaries()}>
        {(summary) => (
          <p class="help">
            <Show when={studio.exportChoice() === 'both'}>{summary.label}: </Show>
            {summary.text}
          </p>
        )}
      </For>

      <Show when={studio.exportChoice() === 'custom'}>
        <div class="fields">
          <Select
            id="custom-rate"
            label="Sample rate"
            tip="sample-rate"
            value={String(studio.customFormat().sampleRate)}
            options={SAMPLE_RATES}
            onChange={(v) => update({ sampleRate: Number(v) as ExportFormat['sampleRate'] })}
          />
          <Select
            id="custom-depth"
            label="Bit depth"
            tip="bit-depth"
            value={studio.customFormat().format}
            options={BIT_DEPTHS}
            onChange={(v) => update({ format: v as ExportFormat['format'] })}
          />
          <Select
            id="custom-channels"
            label="Channels"
            tip="channels"
            value={String(studio.customFormat().channels)}
            options={CHANNELS}
            onChange={(v) => update({ channels: v === '2' ? 2 : 1 })}
          />
          <Select
            id="custom-level"
            label="Level"
            tip="level"
            value={studio.customFormat().level}
            options={LEVELS}
            onChange={(v) => update({ level: v as ExportFormat['level'] })}
          />
        </div>
        <Show when={!hits()}>
          <label class="check" for="custom-loop" data-tip="loop-points">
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
      </Show>

      <button
        type="button"
        class="button accent large"
        data-tip="export"
        disabled={studio.exporting()}
        onClick={() => studio.exportNow()}
      >
        {studio.exportLabel()}
      </button>

      <div
        class="exported"
        role="status"
        ref={(el) => {
          confirmation = el;
        }}
      >
        <Show when={studio.exported()}>
          {(name) => (
            <>
              <p class="exported-name">Downloaded {name()}.</p>
              <For each={targets()}>
                {(target) => (
                  <div class="setup">
                    <h2 class="setup-title">Load it on your {TARGETS[target].label}</h2>
                    <ol class="steps">
                      <For each={studio.setupFor(target)}>{(step) => <li>{step}</li>}</For>
                    </ol>
                  </div>
                )}
              </For>
            </>
          )}
        </Show>
      </div>

      <Show when={studio.exportChoice() === 'tonverk' && !hits()}>
        <label class="check" for="octave-set" data-tip="octave-set">
          <input
            type="checkbox"
            id="octave-set"
            name="octave-set"
            aria-describedby="octave-set-help"
            checked={studio.octaveSet()}
            onChange={(e) => studio.setOctaveSet(e.currentTarget.checked)}
          />
          Octave set for the Multi Player
        </label>
        <p class="help" id="octave-set-help">
          One file per octave, so high and low notes both stay clean.
        </p>
      </Show>

      <Show when={tableChoices()}>
        <Select
          id="table-wave-size"
          label="Wave size"
          tip="wave-size"
          value={String(studio.tableOptions().waveSize)}
          options={waveSizes()}
          onChange={(v) => studio.setTableOptions({ waveSize: Number(v) as WaveSize })}
        />
        <label class="check" for="table-stepped" data-tip="stepped">
          <input
            type="checkbox"
            id="table-stepped"
            name="table-stepped"
            aria-describedby="table-stepped-help"
            checked={studio.tableOptions().stepped}
            onChange={(e) => studio.setTableOptions({ stepped: e.currentTarget.checked })}
          />
          Step between waves instead of gliding
        </label>
        <p class="help" id="table-stepped-help">
          Steps need 512 samples or fewer.
        </p>
      </Show>

      <Show when={!studio.exported()}>
        <For each={targets()}>
          {(target) => (
            <details class="setup">
              <summary>How to load it on your {TARGETS[target].label}</summary>
              <ol class="steps">
                <For each={studio.setupFor(target)}>{(step) => <li>{step}</li>}</For>
              </ol>
            </details>
          )}
        </For>
      </Show>
    </section>
  );
}

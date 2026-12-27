import type { LevelMode } from '../dsp/render.ts';
import type { SampleFormat } from './wav.ts';

export type TargetId = 'digitakt2' | 'tonverk' | 'custom';

export interface ExportFormat {
  sampleRate: 44100 | 48000 | 96000;
  format: SampleFormat;
  channels: 1 | 2;
  level: LevelMode;
  loopChunk: boolean;
}

export interface Target {
  id: TargetId;
  label: string;
  folder: string;
  format: ExportFormat;
  setup: readonly string[];
  tableSetup: readonly string[];
}

export const TARGETS: Record<'digitakt2' | 'tonverk', Target> = {
  digitakt2: {
    id: 'digitakt2',
    label: 'Digitakt II',
    folder: 'Digitakt II',
    format: { sampleRate: 48000, format: 'pcm16', channels: 1, level: 'matched', loopChunk: false },
    setup: [
      'Copy the WAV over with Elektron Transfer.',
      'Choose the Oneshot machine and assign the sample.',
      'Set PLAY to FORWARD LOOP.',
    ],
    tableSetup: [
      'Copy the WAV over with Elektron Transfer.',
      'Choose the Grid machine and assign the sample.',
      'Set GRID to N, LEN to 1 and PLAY to FORWARD LOOP.',
      'Turn SLICE, or point an LFO at it, to move through the waves.',
    ],
  },
  tonverk: {
    id: 'tonverk',
    label: 'Tonverk',
    folder: 'Tonverk',
    format: {
      sampleRate: 48000,
      format: 'float32',
      channels: 1,
      level: 'matched',
      loopChunk: false,
    },
    setup: [
      'Turn on USB DISK MODE and copy the WAV to User/Samples.',
      'Choose the Single Player machine and assign the sample.',
      'Set PLAY MODE to FORWARD LOOP and the amp page LOOP MODE to CONT.',
    ],
    tableSetup: [
      'Turn on USB DISK MODE and copy the WAV to User/Wavetables.',
      'Choose the Wavefinder or Waveswarmer machine and assign the wavetable.',
      'Turn POS, or use ANIM or an LFO on it, to move through the waves.',
    ],
  },
};

export function tableSetup(target: TargetId, count: number): string[] {
  if (target === 'custom') return [];
  return TARGETS[target].tableSetup.map((step) => step.replace('GRID to N', `GRID to ${count}`));
}

const TONVERK_LOOP_SETUP: readonly string[] = [
  'Turn on USB DISK MODE and copy the WAV to User/Samples.',
  'Single Player: set PLAY MODE to FORWARD LOOP and the amp page LOOP MODE to CONT.',
  'Grainer: assign the sample and use SCAN to drift through it. 4 seconds or more works best.',
];

export function loopSetup(target: TargetId): string[] {
  if (target === 'custom') return [];
  return [...(target === 'tonverk' ? TONVERK_LOOP_SETUP : TARGETS[target].setup)];
}

export const DEFAULT_CUSTOM: ExportFormat = {
  sampleRate: 48000,
  format: 'pcm24',
  channels: 1,
  level: 'matched',
  loopChunk: true,
};

const FORMAT_BITS: Record<SampleFormat, number> = { pcm16: 16, pcm24: 24, float32: 32 };

export function formatSummary(f: ExportFormat): string {
  const bits = FORMAT_BITS[f.format];
  const depth = f.format === 'float32' ? '32-bit float' : `${bits}-bit`;
  const channels = f.channels === 1 ? 'mono' : 'stereo';
  const kbit = (f.sampleRate * bits * f.channels) / 1000;
  return `${f.sampleRate / 1000} kHz · ${depth} · ${channels} · ${kbit.toLocaleString('en-US')} kbit/s`;
}

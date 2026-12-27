import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { synthesise } from '../src/dsp/fft.ts';
import type { SampleFormat, WavLoop } from '../src/export/wav.ts';
import { encodeWav } from '../src/export/wav.ts';
import { planLoop } from '../src/model/pitch.ts';

const RATE = 48000;
const PEAK = 0.8;
const FRAMES = 64;
const GRID_LENGTH = planLoop(36, RATE).length;
const LONG_NAME = 'T8-ABCDEFGHIJKLMNOPQRSTUVWXYZ-0123456789-abcdefghijklmnopqrstuvwxyz.wav';

const root = join(import.meta.dirname, '..', 'hardware-test');

function normalise(x: Float64Array): Float64Array {
  let max = 0;
  for (const v of x) max = Math.max(max, Math.abs(v));
  return max < 1e-9 ? x : x.map((v) => (v / max) * PEAK);
}

function saw(length: number, harmonics: number): Float64Array {
  const re = new Float64Array(harmonics + 1);
  const im = new Float64Array(harmonics + 1);
  for (let k = 1; k <= harmonics; k++) im[k] = 1 / k;
  return normalise(synthesise({ re, im }, length));
}

function table(length: number): Float64Array {
  const out = new Float64Array(FRAMES * length);
  for (let i = 0; i < FRAMES; i++) out.set(saw(length, 1 + i), i * length);
  return out;
}

function pitchTone(): Float64Array {
  const length = 2 * RATE;
  const fade = 0.005 * RATE;
  return Float64Array.from({ length }, (_, n) => {
    const gain = Math.min(1, n / fade, (length - 1 - n) / fade);
    return PEAK * gain * Math.sin((2 * Math.PI * 261.63 * n) / RATE);
  });
}

function loopTone(): Float64Array {
  return Float64Array.from({ length: 2 * RATE }, (_, n) => {
    const hz = n < RATE ? 220 : 440;
    return PEAK * Math.sin((2 * Math.PI * hz * n) / RATE);
  });
}

function writeDevice(folder: string, format: SampleFormat, extra: [string, Float64Array][]): void {
  const dir = join(root, folder);
  mkdirSync(dir, { recursive: true });
  const write = (name: string, samples: Float64Array, loop?: WavLoop) => {
    const bytes = encodeWav(samples, {
      sampleRate: RATE,
      format,
      channels: 1,
      ...(loop ? { loop } : {}),
    });
    writeFileSync(join(dir, name), bytes);
  };

  write('T1-pitch-m60.wav', pitchTone());
  write('T2-loop-0096.wav', saw(96, 40));
  write('T3-loop-0184.wav', saw(184, 40));
  write('T4-loop-0367.wav', saw(367, 40));
  write('T5-loop-0734.wav', saw(GRID_LENGTH, 40));
  write('T6-loop-2048.wav', saw(2048, 40));
  write('T7-smpl-loop.wav', loopTone(), { midi: 69, cents: 0, start: RATE, end: 2 * RATE - 1 });
  write(LONG_NAME, saw(GRID_LENGTH, 40));
  for (const [name, samples] of extra) write(name, samples);
}

writeDevice('Digitakt II', 'pcm16', [['T9-grid64.wav', table(GRID_LENGTH)]]);
writeDevice('Tonverk', 'float32', [
  ['T9-table.wav', table(2048)],
  ['T10-table_wt512.wav', table(512)],
  ['T11-table_wt512r.wav', table(512)],
]);

function sharedChecks(loopSetting: string): [string, string][] {
  const loops = ['T2-loop-0096', 'T3-loop-0184', 'T4-loop-0367', 'T5-loop-0734', 'T6-loop-2048'];
  return [
    [
      'T1-pitch-m60.wav',
      'Play it as a one-shot with a tuner connected. Which trig key gives a tuner reading of 261.6 Hz (C in the middle octave)?',
    ],
    ...loops.map((name): [string, string] => [
      `${name}.wav`,
      `Set ${loopSetting} and hold a note. Does it hold a steady click-free tone? Note the length if it fails.`,
    ]),
    [
      'T7-smpl-loop.wav',
      `Set ${loopSetting} and set no loop points by hand. Do you hear the lower tone first and then only the higher tone (loop points are read), or both repeating (ignored)?`,
    ],
    [LONG_NAME, 'Browse to the file. How many characters of the name are visible?'],
  ];
}

const devices: [string, [string, string][]][] = [
  [
    'Digitakt II',
    [
      ...sharedChecks('forward loop'),
      [
        'T9-grid64.wav',
        'Choose the Grid machine and set GRID 64. Does each slice play a clean tone that gets brighter?',
      ],
    ],
  ],
  [
    'Tonverk',
    [
      ...sharedChecks('forward loop with LOOP MODE CONT'),
      ['T9-table.wav', 'Load it in Wavefinder. Does sweeping POS get smoothly brighter?'],
      ['T10-table_wt512.wav', 'Load it in Wavefinder. Is it the same tone and pitch as T9?'],
      [
        'T11-table_wt512r.wav',
        'Load it in Wavefinder. Is it the same tone and pitch as T9, and does sweeping POS step rather than glide?',
      ],
    ],
  ],
];

const checklist = [
  '# Hardware checklist',
  ...devices.flatMap(([device, checks]) => [
    '',
    `## ${device}`,
    '',
    ...checks.map(([file, check], i) => `${i + 1}. \`${file}\`: ${check}\n\n   Answer:\n`),
  ]),
].join('\n');

writeFileSync(join(root, 'CHECKLIST.md'), checklist);
console.log(`Wrote ${root}`);

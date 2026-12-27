import { strToU8 } from 'fflate';
import { renderShot } from '../dsp/shot.ts';
import { displayNote, elektronNote, midiToHz } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import { hashText } from '../model/recipe.ts';
import type { Shot } from '../model/shot.ts';
import { hashShot } from '../model/shot.ts';
import type { ExportFile } from './pack.ts';
import { setupLines, uniqueStem, zipFile } from './pack.ts';
import type { ExportFormat, TargetId } from './targets.ts';
import { TARGETS } from './targets.ts';
import { encodeWav } from './wav.ts';

export type ShotTarget = TargetId | 'both';

const CHAIN_COUNTS = [2, 4, 8, 16, 32, 64] as const;
const MAX_CHAIN = 64;

const SHOT_SETUP: Record<'digitakt2' | 'tonverk', readonly string[]> = {
  digitakt2: [
    'Copy the WAV over with Elektron Transfer.',
    'Choose the Oneshot machine and assign the sample.',
    'Set PLAY to FORWARD.',
  ],
  tonverk: [
    'Turn on USB DISK MODE and copy the WAV to User/Samples.',
    'Choose Single Player with PLAY MODE set to FORWARD, or put it on a Subtrack.',
  ],
};

export function shotSetup(target: TargetId): string[] {
  return target === 'custom' ? [] : [...SHOT_SETUP[target]];
}

export function chainSetup(target: 'digitakt2' | 'tonverk', count: number): string[] {
  if (target === 'tonverk') {
    return [SHOT_SETUP.tonverk[0]!, `The file holds ${count} equal slices, one hit in each.`];
  }
  return [
    'Copy the WAV over with Elektron Transfer.',
    'Choose the Grid machine and assign the sample.',
    `Set GRID to ${count} and PLAY to FORWARD.`,
    'Pick a hit with SLICE.',
  ];
}

function hitWord(shot: Shot): string {
  const { drive, crush, noise, decay } = shot;
  let word: string | null = null;
  let best = 0.3;
  for (const [name, score] of [
    ['hard', drive],
    ['crushed', crush],
    ['noisy', noise],
  ] as const) {
    if (score > best) {
      word = name;
      best = score;
    }
  }
  return word ?? (decay > 0.6 ? 'long' : decay < 0.25 ? 'short' : 'clean');
}

export function shotStem(shot: Shot, recipe: Recipe): string {
  const { midi, kind } = shot;
  return `${elektronNote(midi)}-m${midi}_${kind}-${hitWord(shot)}_hit_${hashShot(shot, recipe)}`;
}

function formatFor(target: TargetId, custom: ExportFormat): ExportFormat {
  return target === 'custom' ? custom : TARGETS[target].format;
}

// Hits are always mono, keep their own peak level and never loop.
export function encodeHit(samples: Float64Array, format: ExportFormat): Uint8Array<ArrayBuffer> {
  return encodeWav(samples, {
    sampleRate: format.sampleRate,
    format: format.format,
    channels: 1,
  });
}

function devicesFor(target: ShotTarget): readonly TargetId[] {
  return target === 'both' ? ['digitakt2', 'tonverk'] : [target];
}

function folderOf(target: TargetId): string {
  return target === 'custom' ? '' : `${TARGETS[target].folder}/`;
}

function setups(
  devices: readonly TargetId[],
  steps: (id: 'digitakt2' | 'tonverk') => readonly string[],
): string[] {
  return setupLines(
    devices.flatMap((id) =>
      id === 'custom' ? [] : [{ label: TARGETS[id].label, setup: steps(id) }],
    ),
  );
}

/** One render per sample rate, shared by the devices. */
function renderer(recipe: Recipe) {
  const cache = new Map<string, Float64Array>();
  return (shot: Shot, sampleRate: number): Float64Array => {
    const key = `${sampleRate}|${JSON.stringify(shot)}`;
    const samples = cache.get(key) ?? renderShot(shot, recipe, sampleRate);
    cache.set(key, samples);
    return samples;
  };
}

function shotsJson(shots: readonly Shot[], recipe: Recipe): Uint8Array {
  const sound = shots.some((shot) => shot.body === 'sound');
  return strToU8(JSON.stringify({ shots, ...(sound ? { recipe } : {}) }, null, 2));
}

export function exportShot(
  shot: Shot,
  recipe: Recipe,
  target: ShotTarget,
  custom: ExportFormat,
): ExportFile {
  const stem = shotStem(shot, recipe);
  const render = renderer(recipe);
  const encode = (id: TargetId) => {
    const format = formatFor(id, custom);
    return encodeHit(render(shot, format.sampleRate), format);
  };
  if (target !== 'both') {
    return { name: `${stem}.wav`, bytes: encode(target), mime: 'audio/wav' };
  }
  const devices = devicesFor(target);
  const entries: Record<string, Uint8Array> = {};
  for (const id of devices) entries[`${folderOf(id)}${stem}.wav`] = encode(id);
  const { sampleRate } = TARGETS.digitakt2.format;
  const readme = [
    stem,
    '',
    `Pitch: ${displayNote(shot.midi)} (MIDI ${shot.midi}, ${midiToHz(shot.midi).toFixed(2)} Hz)`,
    `Length: ${(render(shot, sampleRate).length / sampleRate).toFixed(2)} s`,
    ...setups(devices, shotSetup),
    '',
  ];
  entries['shot.json'] = shotsJson([shot], recipe);
  entries['README.txt'] = strToU8(readme.join('\n'));
  return zipFile(`vagverk_${stem}.zip`, entries);
}

export function exportKit(
  shots: readonly Shot[],
  recipe: Recipe,
  target: ShotTarget,
  custom: ExportFormat,
): ExportFile {
  if (shots.length === 0) throw new RangeError('A kit needs at least one hit');
  const devices = devicesFor(target);
  const render = renderer(recipe);
  const entries: Record<string, Uint8Array> = {};
  const seen = new Map<string, number>();
  const stems = shots.map((shot) => {
    const stem = uniqueStem(shotStem(shot, recipe), seen);
    for (const id of devices) {
      const format = formatFor(id, custom);
      entries[`${folderOf(id)}${stem}.wav`] = encodeHit(render(shot, format.sampleRate), format);
    }
    return stem;
  });
  entries['shots.json'] = shotsJson(shots, recipe);
  entries['README.txt'] = strToU8([...stems, ...setups(devices, shotSetup), ''].join('\n'));
  return zipFile(`vagverk_kit_${shots.length}_${hashText(stems.join('|'))}.zip`, entries);
}

export function exportKitChain(
  shots: readonly Shot[],
  recipe: Recipe,
  target: ShotTarget,
  custom: ExportFormat,
): ExportFile {
  if (shots.length === 0) throw new RangeError('A chain needs at least one hit');
  const used = shots.slice(0, MAX_CHAIN);
  const count = CHAIN_COUNTS.find((n) => n >= used.length)!;
  const list = Array.from({ length: count }, (_, i) => used[i % used.length]!);
  const stems = list.map((shot) => shotStem(shot, recipe));
  const name = `kit_ch${count}_${hashText(stems.join('|'))}`;
  const render = renderer(recipe);
  const encode = (id: TargetId) => {
    const format = formatFor(id, custom);
    const hits = list.map((shot) => render(shot, format.sampleRate));
    const slice = Math.max(...hits.map((hit) => hit.length));
    const chain = new Float64Array(slice * count);
    hits.forEach((hit, i) => {
      chain.set(hit, i * slice);
    });
    return encodeHit(chain, format);
  };
  if (target !== 'both') {
    return { name: `${name}.wav`, bytes: encode(target), mime: 'audio/wav' };
  }
  const devices = devicesFor(target);
  const entries: Record<string, Uint8Array> = {};
  for (const id of devices) entries[`${folderOf(id)}${name}.wav`] = encode(id);
  const readme = [
    `${name}.wav`,
    '',
    ...stems.map((stem, i) => `Slice ${i + 1}: ${stem}`),
    ...setups(devices, (id) => chainSetup(id, count)),
    '',
  ];
  entries['shots.json'] = shotsJson(used, recipe);
  entries['README.txt'] = strToU8(readme.join('\n'));
  return zipFile(`vagverk_${name}.zip`, entries);
}

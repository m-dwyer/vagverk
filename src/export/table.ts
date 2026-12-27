import { strToU8, zipSync } from 'fflate';
import type { Tone } from '../dsp/render.ts';
import { renderTone } from '../dsp/render.ts';
import { layOut, renderWaves } from '../dsp/table.ts';
import { elektronNote, planLoop } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import { hashText, makeRecipe } from '../model/recipe.ts';
import type { Sound } from '../model/table.ts';
import { endSound, hashSound } from '../model/table.ts';
import { fileStem, shapeWord } from './naming.ts';
import type { ExportFile } from './pack.ts';
import type { ExportFormat } from './targets.ts';
import { TARGETS, tableSetup } from './targets.ts';
import { encodeWav } from './wav.ts';

export const WAVE_SIZES = [2048, 1024, 512, 256, 128, 64, 32] as const;
export type WaveSize = (typeof WAVE_SIZES)[number];

export interface TableOptions {
  readonly waveSize: WaveSize;
  readonly stepped: boolean;
}

export const DEFAULT_TABLE_OPTIONS: TableOptions = { waveSize: 2048, stepped: false };

const MAX_STEPPED_SIZE = 512;
const CHAIN_COUNTS = [2, 4, 8, 16, 32, 64] as const;
const MAX_CHAIN = 64;

export function fitTableOptions(o: TableOptions): TableOptions {
  return o.stepped && o.waveSize > MAX_STEPPED_SIZE ? { ...o, waveSize: MAX_STEPPED_SIZE } : o;
}

export type TableTarget = 'digitakt2' | 'tonverk' | 'custom';

function formatFor(target: TableTarget, custom: ExportFormat): ExportFormat {
  return target === 'custom' ? custom : TARGETS[target].format;
}

// Digitakt II plays a slice at the sample's own rate, so its waves are whole loops at the pitch.
function waveShape(midi: number, target: TableTarget, options: TableOptions) {
  if (target !== 'digitakt2') {
    return { length: fitTableOptions(options).waveSize, cycles: 1, cents: null };
  }
  const { length, cycles, cents } = planLoop(midi, TARGETS.digitakt2.format.sampleRate);
  return { length, cycles, cents };
}

function tableSuffix(options: TableOptions): string {
  const { waveSize, stepped } = fitTableOptions(options);
  if (stepped) return `_wt${waveSize}r`;
  return waveSize === 2048 ? '' : `_wt${waveSize}`;
}

export function tableStem(sound: Sound, target: TableTarget, options: TableOptions): string {
  const { midi, source } = sound.recipe;
  const name = `${source}-${shapeWord(sound.recipe)}`;
  const hash = hashSound(sound);
  if (target === 'digitakt2') {
    return `${elektronNote(midi)}-m${midi}_${name}_ch${sound.table.waves}_${hash}`;
  }
  return `${name}_tbl_${hash}${tableSuffix(options)}`;
}

function summary(count: number, length: number, format: ExportFormat): string {
  const depth =
    format.format === 'float32' ? '32-bit float' : format.format === 'pcm24' ? '24-bit' : '16-bit';
  return `${count} waves × ${length} samples · ${format.sampleRate / 1000} kHz · ${depth}`;
}

export function tableSummary(
  sound: Sound,
  target: TableTarget,
  options: TableOptions,
  format: ExportFormat,
): string {
  const { length } = waveShape(sound.recipe.midi, target, options);
  return summary(sound.table.waves, length, format);
}

export function soundWaves(sound: Sound): Tone[] {
  const end = endSound(sound.recipe, sound.style, sound.table);
  return [...renderWaves(sound.recipe, end, sound.table)];
}

export function encodeWaves(
  tones: readonly Tone[],
  midi: number,
  target: TableTarget,
  options: TableOptions,
  custom: ExportFormat,
) {
  const format = formatFor(target, custom);
  const { length, cycles, cents } = waveShape(midi, target, options);
  // Elektron's factory wavetables are scaled to peak as a whole file.
  const level = target === 'tonverk' ? 'peak' : format.level;
  const samples = layOut(tones, length, cycles, level, target === 'digitakt2');
  const bytes = encodeWav(samples, {
    sampleRate: format.sampleRate,
    format: format.format,
    channels: format.channels,
  });
  return { bytes, cents, summary: summary(tones.length, length, format) };
}

interface WaveFile {
  tones: readonly Tone[];
  midi: number;
  stem: (target: TableTarget) => string;
  extra: Record<string, Uint8Array>;
}

function exportWaves(
  file: WaveFile,
  target: TableTarget | 'both',
  options: TableOptions,
  custom: ExportFormat,
): ExportFile {
  const encode = (to: TableTarget) => encodeWaves(file.tones, file.midi, to, options, custom);
  if (target !== 'both') {
    return { name: `${file.stem(target)}.wav`, bytes: encode(target).bytes, mime: 'audio/wav' };
  }
  const entries: Record<string, Uint8Array> = {};
  const readme = [`${file.tones.length} waves`];
  for (const id of ['digitakt2', 'tonverk'] as const) {
    const { folder, label } = TARGETS[id];
    const encoded = encode(id);
    entries[`${folder}/${file.stem(id)}.wav`] = encoded.bytes;
    const steps = tableSetup(id, file.tones.length).map((step, i) => `${i + 1}. ${step}`);
    readme.push('', label, `${file.stem(id)}.wav`, encoded.summary, ...steps);
  }
  Object.assign(entries, file.extra);
  entries['README.txt'] = strToU8([...readme, ''].join('\n'));
  const zipped = zipSync(entries, { level: 0 });
  return {
    name: `vagverk_${file.stem('digitakt2')}.zip`,
    bytes: new Uint8Array(zipped),
    mime: 'application/zip',
  };
}

export function exportTable(
  sound: Sound,
  target: TableTarget | 'both',
  options: TableOptions,
  custom: ExportFormat,
): ExportFile {
  const { recipe, style, table } = sound;
  const file: WaveFile = {
    tones: soundWaves(sound),
    midi: recipe.midi,
    stem: (to) => tableStem(sound, to, options),
    extra: { 'sound.json': strToU8(JSON.stringify({ recipe, style, table }, null, 2)) },
  };
  return exportWaves(file, target, options, custom);
}

function chainList(recipes: readonly Recipe[]): Recipe[] {
  const first = recipes[0];
  if (!first) throw new RangeError('A chain needs at least one recipe');
  const used = recipes.slice(0, MAX_CHAIN);
  const count = CHAIN_COUNTS.find((n) => n >= used.length)!;
  return Array.from({ length: count }, (_, i) =>
    makeRecipe({ ...used[i % used.length]!, midi: first.midi }),
  );
}

export function exportChain(
  recipes: readonly Recipe[],
  target: TableTarget | 'both',
  options: TableOptions,
  custom: ExportFormat,
): ExportFile {
  const list = chainList(recipes);
  const { midi } = list[0]!;
  const hash = hashText(list.map(fileStem).join('|'));
  const file: WaveFile = {
    tones: list.map(renderTone),
    midi,
    stem: (to) =>
      to === 'digitakt2'
        ? `${elektronNote(midi)}-m${midi}_mix_ch${list.length}_${hash}`
        : `mix_tbl_${hash}${tableSuffix(options)}`,
    extra: {},
  };
  return exportWaves(file, target, options, custom);
}

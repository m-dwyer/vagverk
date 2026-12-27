import { strToU8, zipSync } from 'fflate';
import { renderLoop } from '../dsp/render.ts';
import { renderShot } from '../dsp/shot.ts';
import type { LongLoop } from '../dsp/stack.ts';
import { renderLong } from '../dsp/stack.ts';
import { displayNote, midiToHz } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import type { Shot } from '../model/shot.ts';
import { isStacked, NO_STACK } from '../model/stack.ts';
import type { Sound } from '../model/table.ts';
import { isMoving } from '../model/table.ts';
import { fileStem } from './naming.ts';
import { encodeHit, shotSetup, shotStem } from './shot.ts';
import { encodeLong, stackFormat, stackStem } from './stack.ts';
import type { TableOptions, TableTarget } from './table.ts';
import { DEFAULT_TABLE_OPTIONS, encodeWaves, soundWaves, tableStem } from './table.ts';
import type { ExportFormat, Target } from './targets.ts';
import { loopSetup, TARGETS, tableSetup } from './targets.ts';
import { encodeWav } from './wav.ts';

export interface ExportFile {
  name: string;
  bytes: Uint8Array<ArrayBuffer>;
  mime: string;
}

function encodeRecipe(recipe: Recipe, format: ExportFormat) {
  const { samples, plan } = renderLoop(recipe, format.sampleRate, format.level);
  const bytes = encodeWav(samples, {
    sampleRate: format.sampleRate,
    format: format.format,
    channels: format.channels,
    ...(format.loopChunk ? { loop: { midi: recipe.midi, cents: plan.cents } } : {}),
  });
  return { bytes, plan };
}

export function exportSingle(recipe: Recipe, format: ExportFormat): ExportFile {
  return {
    name: `${fileStem(recipe)}.wav`,
    bytes: encodeRecipe(recipe, format).bytes,
    mime: 'audio/wav',
  };
}

export function setupLines(targets: readonly Pick<Target, 'label' | 'setup'>[]): string[] {
  return targets.flatMap((target) => [
    '',
    target.label,
    ...target.setup.map((step, i) => `${i + 1}. ${step}`),
  ]);
}

export function zipFile(name: string, entries: Record<string, Uint8Array>): ExportFile {
  const zipped = zipSync(entries, { level: 0 });
  return { name, bytes: new Uint8Array(zipped), mime: 'application/zip' };
}

export function exportBoth(recipe: Recipe): ExportFile {
  const stem = fileStem(recipe);
  const digitakt = encodeRecipe(recipe, TARGETS.digitakt2.format);
  const tonverk = encodeRecipe(recipe, TARGETS.tonverk.format);
  const { plan } = digitakt;
  const readme = [
    stem,
    '',
    `Pitch: ${displayNote(recipe.midi)} (MIDI ${recipe.midi}, ${midiToHz(recipe.midi).toFixed(2)} Hz)`,
    `Loop: ${plan.length} samples, ${plan.cycles} ${plan.cycles === 1 ? 'cycle' : 'cycles'}`,
    `Cents: ${plan.cents.toFixed(1)}`,
    ...setupLines([TARGETS.digitakt2, TARGETS.tonverk]),
    '',
  ].join('\n');
  return zipFile(`vagverk_${stem}.zip`, {
    [`${TARGETS.digitakt2.folder}/${stem}.wav`]: digitakt.bytes,
    [`${TARGETS.tonverk.folder}/${stem}.wav`]: tonverk.bytes,
    'recipe.json': strToU8(JSON.stringify(recipe, null, 2)),
    'README.txt': strToU8(readme),
  });
}

export interface PackItem {
  recipe: Recipe;
  name?: string;
  sound?: Sound;
  shot?: Shot;
}

export type PackFormat =
  | { kind: 'devices'; targets: readonly ('digitakt2' | 'tonverk')[] }
  | { kind: 'custom'; format: ExportFormat };

function packLabel(label: string): string {
  const cleaned = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'sounds';
}

function stackedSound(item: PackItem): Sound | null {
  return !item.shot && item.sound && isStacked(item.sound.stack ?? NO_STACK) ? item.sound : null;
}

function movingSound(item: PackItem): Sound | null {
  return !item.shot && item.sound && !stackedSound(item) && isMoving(item.sound.table)
    ? item.sound
    : null;
}

interface PackOutput {
  target: TableTarget;
  prefix: string;
  format: ExportFormat;
  seen: Map<string, number>;
}

export function uniqueStem(stem: string, seen: Map<string, number>): string {
  const count = (seen.get(stem) ?? 0) + 1;
  seen.set(stem, count);
  // The Tonverk reads the wave size only from the very end of the name.
  return count === 1 ? stem : stem.replace(/(_wt\d+r?)?$/, `-${count}$1`);
}

function tableSetupLines(items: readonly PackItem[], targets: readonly Target[]): string[] {
  const counts = new Set(items.flatMap((item) => movingSound(item)?.table.waves ?? []));
  return [...counts].flatMap((count) =>
    targets.flatMap((target) => [
      '',
      `${target.label}, ${count} waves`,
      ...tableSetup(target.id, count).map((step, i) => `${i + 1}. ${step}`),
    ]),
  );
}

function loopSetupLines(items: readonly PackItem[], targets: readonly Target[]): string[] {
  if (!items.some(stackedSound)) return [];
  return targets.flatMap((target) => [
    '',
    `${target.label}, loops`,
    ...loopSetup(target.id).map((step, i) => `${i + 1}. ${step}`),
  ]);
}

function hitSetupLines(items: readonly PackItem[], targets: readonly Target[]): string[] {
  if (!items.some((item) => item.shot)) return [];
  return targets.flatMap((target) => [
    '',
    `${target.label}, hits`,
    ...shotSetup(target.id).map((step, i) => `${i + 1}. ${step}`),
  ]);
}

export function exportPack(
  items: readonly PackItem[],
  format: PackFormat,
  label: string,
  presetsJson: string,
  tableOptions: TableOptions = DEFAULT_TABLE_OPTIONS,
): ExportFile {
  const targets = format.kind === 'devices' ? format.targets.map((id) => TARGETS[id]) : [];
  const outputs: PackOutput[] =
    format.kind === 'custom'
      ? [{ target: 'custom', prefix: '', format: format.format, seen: new Map() }]
      : format.targets.map((id) => ({
          target: id,
          prefix: `${TARGETS[id].folder}/`,
          format: TARGETS[id].format,
          seen: new Map(),
        }));
  const entries: Record<string, Uint8Array> = {};
  const sounds = items.map((item) => {
    const { recipe, name, shot } = item;
    const stacked = stackedSound(item);
    const loops = new Map<string, LongLoop>();
    const sound = movingSound(item);
    const tones = sound ? soundWaves(sound) : [];
    const stems = new Set<string>();
    let cents: number | null = null;
    for (const output of outputs) {
      let base: string;
      if (shot) base = shotStem(shot, recipe);
      else if (stacked) base = stackStem(stacked);
      else if (sound) base = tableStem(sound, output.target, tableOptions);
      else base = fileStem(recipe);
      const stem = uniqueStem(base, output.seen);
      stems.add(stem);
      if (shot) {
        const samples = renderShot(shot, recipe, output.format.sampleRate);
        entries[`${output.prefix}${stem}.wav`] = encodeHit(samples, output.format);
      } else if (stacked) {
        const format = stackFormat(output.target, output.format);
        const key = `${format.sampleRate}|${format.level}`;
        const loop = loops.get(key) ?? renderLong(stacked, format.sampleRate, format.level);
        loops.set(key, loop);
        entries[`${output.prefix}${stem}.wav`] = encodeLong(loop, stacked.recipe.midi, format);
        cents = loop.plan.cents;
      } else if (sound) {
        const { midi } = sound.recipe;
        const encoded = encodeWaves(tones, midi, output.target, tableOptions, output.format);
        entries[`${output.prefix}${stem}.wav`] = encoded.bytes;
        cents = encoded.cents ?? cents;
      } else {
        const encoded = encodeRecipe(recipe, output.format);
        entries[`${output.prefix}${stem}.wav`] = encoded.bytes;
        cents = encoded.plan.cents;
      }
    }
    return [
      [...stems].join(', '),
      ...(name ? [name] : []),
      ...(cents === null ? [] : [`${cents.toFixed(1)} cents`]),
    ].join(' · ');
  });
  const still = items.some((item) => !item.shot && !movingSound(item) && !stackedSound(item));
  const readme = [
    ...sounds,
    ...(still ? setupLines(targets) : []),
    ...loopSetupLines(items, targets),
    ...tableSetupLines(items, targets),
    ...hitSetupLines(items, targets),
    '',
  ];
  entries['vagverk-presets.json'] = strToU8(presetsJson);
  entries['README.txt'] = strToU8(readme.join('\n'));
  return zipFile(`vagverk-pack_${packLabel(label)}_${items.length}.zip`, entries);
}

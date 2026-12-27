import { strToU8, zipSync } from 'fflate';
import { renderLoop } from '../dsp/render.ts';
import { displayNote, midiToHz } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import { fileStem } from './naming.ts';
import type { ExportFormat, Target } from './targets.ts';
import { TARGETS } from './targets.ts';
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

function setupLines(targets: readonly Target[]): string[] {
  return targets.flatMap((target) => [
    '',
    target.label,
    ...target.setup.map((step, i) => `${i + 1}. ${step}`),
  ]);
}

function zipFile(name: string, entries: Record<string, Uint8Array>): ExportFile {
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

function uniqueStems(items: readonly PackItem[]): string[] {
  const seen = new Map<string, number>();
  return items.map(({ recipe }) => {
    const stem = fileStem(recipe);
    const count = (seen.get(stem) ?? 0) + 1;
    seen.set(stem, count);
    return count === 1 ? stem : `${stem}-${count}`;
  });
}

export function exportPack(
  items: readonly PackItem[],
  format: PackFormat,
  label: string,
  presetsJson: string,
): ExportFile {
  const targets = format.kind === 'devices' ? format.targets.map((id) => TARGETS[id]) : [];
  const outputs =
    format.kind === 'custom'
      ? [{ prefix: '', format: format.format }]
      : targets.map((target) => ({ prefix: `${target.folder}/`, format: target.format }));
  const stems = uniqueStems(items);
  const entries: Record<string, Uint8Array> = {};
  const sounds = items.map(({ recipe, name }, i) => {
    const stem = stems[i]!;
    let cents = 0;
    for (const output of outputs) {
      const encoded = encodeRecipe(recipe, output.format);
      entries[`${output.prefix}${stem}.wav`] = encoded.bytes;
      cents = encoded.plan.cents;
    }
    return [stem, ...(name ? [name] : []), `${cents.toFixed(1)} cents`].join(' · ');
  });
  entries['vagverk-presets.json'] = strToU8(presetsJson);
  entries['README.txt'] = strToU8([...sounds, ...setupLines(targets), ''].join('\n'));
  return zipFile(`vagverk-pack_${packLabel(label)}_${items.length}.zip`, entries);
}

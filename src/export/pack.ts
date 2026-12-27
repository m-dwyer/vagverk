import { strToU8, zipSync } from 'fflate';
import { renderLoop } from '../dsp/render.ts';
import { displayNote, midiToHz } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import { fileStem } from './naming.ts';
import type { ExportFormat } from './targets.ts';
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
    ...[TARGETS.digitakt2, TARGETS.tonverk].flatMap((target) => [
      '',
      target.label,
      ...target.setup.map((step, i) => `${i + 1}. ${step}`),
    ]),
    '',
  ].join('\n');
  const zipped = zipSync(
    {
      [`${TARGETS.digitakt2.folder}/${stem}.wav`]: digitakt.bytes,
      [`${TARGETS.tonverk.folder}/${stem}.wav`]: tonverk.bytes,
      'recipe.json': strToU8(JSON.stringify(recipe, null, 2)),
      'README.txt': strToU8(readme),
    },
    { level: 0 },
  );
  return { name: `vagverk_${stem}.zip`, bytes: new Uint8Array(zipped), mime: 'application/zip' };
}

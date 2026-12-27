import { strToU8, zipSync } from 'fflate';
import { synthesise } from '../dsp/fft.ts';
import { finish, renderSpectrum } from '../dsp/render.ts';
import { renderLong } from '../dsp/stack.ts';
import { NOTE_NAMES, planLoop } from '../model/pitch.ts';
import { MIDI_MAX, MIDI_MIN, makeRecipe } from '../model/recipe.ts';
import { isStacked, NO_STACK } from '../model/stack.ts';
import type { Sound } from '../model/table.ts';
import { hashSound } from '../model/table.ts';
import type { ExportFile } from './pack.ts';
import { stackWord } from './stack.ts';
import { TARGETS } from './targets.ts';
import { encodeWav } from './wav.ts';

export const OCTAVE_SETUP: readonly string[] = [
  'Turn on USB DISK MODE and copy the folder to User/Multi-sampled instruments.',
  'Choose the Multi Player machine and load the .sfz file.',
];

function octaveNotes(midi: number): number[] {
  const notes: number[] = [];
  for (let note = MIDI_MIN + (midi % 12); note <= MIDI_MAX; note += 12) notes.push(note);
  return notes;
}

export function octaveStem(sound: Sound): string {
  const { midi, source } = sound.recipe;
  return `${NOTE_NAMES[midi % 12]}_${source}-${stackWord(sound)}_oct_${hashSound(sound)}`;
}

export function octaveSummary(sound: Sound): string {
  const { sampleRate } = TARGETS.tonverk.format;
  const stereo = isStacked(sound.stack ?? NO_STACK) ? ' · stereo' : '';
  const count = octaveNotes(sound.recipe.midi).length;
  return `${count} octaves · ${sampleRate / 1000} kHz · 32-bit float${stereo}`;
}

function renderOctave(sound: Sound, midi: number) {
  const { sampleRate, format, level } = TARGETS.tonverk.format;
  const recipe = makeRecipe({ ...sound.recipe, midi });
  if (isStacked(sound.stack ?? NO_STACK)) {
    const { left, right, plan } = renderLong({ ...sound, recipe }, sampleRate, level);
    const bytes = encodeWav([left, right], { sampleRate, format, channels: 2 });
    return { bytes, frames: plan.length };
  }
  const plan = planLoop(midi, sampleRate, 1024, 0.5, 64);
  const samples = finish(synthesise(renderSpectrum(recipe), plan.length, plan.cycles), level);
  return { bytes: encodeWav(samples, { sampleRate, format, channels: 1 }), frames: plan.length };
}

export function exportOctaves(sound: Sound): ExportFile {
  const stem = octaveStem(sound);
  const entries: Record<string, Uint8Array> = {};
  const sfz = ['<group> loop_mode=loop_sustain'];
  const notes = octaveNotes(sound.recipe.midi);
  notes.forEach((note, i) => {
    const file = `${stem}_m${note}.wav`;
    const { bytes, frames } = renderOctave(sound, note);
    entries[`${stem}/${file}`] = bytes;
    const low = i === 0 ? 0 : note - 6;
    const high = i === notes.length - 1 ? 127 : note + 5;
    sfz.push(
      `<region> sample=${file} pitch_keycenter=${note} lokey=${low} hikey=${high} loop_start=0 loop_end=${frames - 1}`,
    );
  });
  entries[`${stem}/${stem}.sfz`] = strToU8([...sfz, ''].join('\n'));
  const readme = [stem, '', ...OCTAVE_SETUP.map((step, i) => `${i + 1}. ${step}`), ''];
  entries['README.txt'] = strToU8(readme.join('\n'));
  const zipped = zipSync(entries, { level: 0 });
  return { name: `${stem}.zip`, bytes: new Uint8Array(zipped), mime: 'application/zip' };
}

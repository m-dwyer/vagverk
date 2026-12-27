import { strToU8, zipSync } from 'fflate';
import type { LongLoop } from '../dsp/stack.ts';
import { renderLong } from '../dsp/stack.ts';
import { elektronNote } from '../model/pitch.ts';
import { CHORDS, NO_STACK } from '../model/stack.ts';
import type { Sound } from '../model/table.ts';
import { hashSound } from '../model/table.ts';
import { shapeWord } from './naming.ts';
import type { ExportFile } from './pack.ts';
import type { ExportFormat, TargetId } from './targets.ts';
import { loopSetup, TARGETS } from './targets.ts';
import { encodeWav } from './wav.ts';

export function stackWord(sound: Sound): string {
  const { chord } = sound.stack ?? NO_STACK;
  return chord === 'none' ? shapeWord(sound.recipe) : chord;
}

export function stackStem(sound: Sound): string {
  const { midi, source } = sound.recipe;
  return `${elektronNote(midi)}-m${midi}_${source}-${stackWord(sound)}_lp_${hashSound(sound)}`;
}

/** Loops are stereo on both devices, unlike their single waves and tables. */
export function stackFormat(target: TargetId, custom: ExportFormat): ExportFormat {
  return target === 'custom' ? custom : { ...TARGETS[target].format, channels: 2 };
}

export function stackSummary(sound: Sound, format: ExportFormat): string {
  const { seconds, chord, thick, voices } = sound.stack ?? NO_STACK;
  const count = thick > 0 ? voices : 1;
  const voiceText = `${count} ${count === 1 ? 'voice' : 'voices'}`;
  const notes = chord === 'none' ? voiceText : `${CHORDS[chord].length} notes × ${voiceText}`;
  const depth =
    format.format === 'float32' ? '32-bit float' : format.format === 'pcm24' ? '24-bit' : '16-bit';
  const channels = format.channels === 2 ? 'stereo' : 'mono';
  return `${seconds} s loop · ${notes} · ${format.sampleRate / 1000} kHz · ${depth} · ${channels}`;
}

export function encodeLong(
  { left, right, plan }: LongLoop,
  midi: number,
  format: ExportFormat,
): Uint8Array<ArrayBuffer> {
  return encodeWav([left, right], {
    sampleRate: format.sampleRate,
    format: format.format,
    channels: format.channels,
    ...(format.loopChunk ? { loop: { midi, cents: plan.cents } } : {}),
  });
}

export function exportStack(
  sound: Sound,
  target: TargetId | 'both',
  custom: ExportFormat,
): ExportFile {
  const stem = stackStem(sound);
  const { midi } = sound.recipe;
  if (target !== 'both') {
    const format = stackFormat(target, custom);
    const loop = renderLong(sound, format.sampleRate, format.level);
    return { name: `${stem}.wav`, bytes: encodeLong(loop, midi, format), mime: 'audio/wav' };
  }
  const entries: Record<string, Uint8Array> = {};
  const readme = [stem];
  // Both devices take the same rate and level, so one render serves them.
  const { sampleRate, level } = TARGETS.digitakt2.format;
  const loop = renderLong(sound, sampleRate, level);
  for (const id of ['digitakt2', 'tonverk'] as const) {
    const { folder, label } = TARGETS[id];
    const format = stackFormat(id, custom);
    entries[`${folder}/${stem}.wav`] = encodeLong(loop, midi, format);
    const steps = loopSetup(id).map((step, i) => `${i + 1}. ${step}`);
    readme.push('', label, stackSummary(sound, format), ...steps);
  }
  const { recipe, style, table } = sound;
  const stack = sound.stack ?? NO_STACK;
  entries['sound.json'] = strToU8(JSON.stringify({ recipe, style, table, stack }, null, 2));
  entries['README.txt'] = strToU8([...readme, ''].join('\n'));
  const zipped = zipSync(entries, { level: 0 });
  return { name: `vagverk_${stem}.zip`, bytes: new Uint8Array(zipped), mime: 'application/zip' };
}

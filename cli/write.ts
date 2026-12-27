import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path';
import { strToU8, unzipSync } from 'fflate';
import type { Made } from '../src/batch/make.ts';
import { makeSet } from '../src/batch/make.ts';
import type { Measures } from '../src/batch/measure.ts';
import { describeMeasures, measureHit, measureWave } from '../src/batch/measure.ts';
import type { SoundSet } from '../src/batch/set.ts';
import { entrySlug, parseSet } from '../src/batch/set.ts';
import { encodeCycles, MAX_CYCLES } from '../src/dsp/cycles.ts';
import { detectPitch, extractCycles, trimSilence } from '../src/dsp/import.ts';
import { renderShot } from '../src/dsp/shot.ts';
import type { LongLoop } from '../src/dsp/stack.ts';
import { renderLong } from '../src/dsp/stack.ts';
import { exportOctaves, OCTAVE_SETUP } from '../src/export/octaves.ts';
import { exportSingle, uniqueStem } from '../src/export/pack.ts';
import { chainSetup, encodeHit, exportShot, shotSetup, shotStem } from '../src/export/shot.ts';
import { encodeLong, stackFormat, stackStem } from '../src/export/stack.ts';
import {
  DEFAULT_TABLE_OPTIONS,
  encodeWaves,
  exportChain,
  soundWaves,
  tableStem,
} from '../src/export/table.ts';
import type { TargetId } from '../src/export/targets.ts';
import { DEFAULT_CUSTOM, loopSetup, TARGETS, tableSetup } from '../src/export/targets.ts';
import { decodeWav } from '../src/export/wav-read.ts';
import { midiToHz } from '../src/model/pitch.ts';
import { hashText } from '../src/model/recipe.ts';
import { hashShot } from '../src/model/shot.ts';
import { isStacked, NO_STACK } from '../src/model/stack.ts';
import { hashSound, isMoving, NO_TABLE } from '../src/model/table.ts';
import type { UserPreset } from '../src/state/presets.ts';
import { serialisePresets } from '../src/state/presets.ts';
import { shareUrl } from '../src/state/share.ts';
import type { MakeArgs } from './args.ts';
import { InputError } from './args.ts';

export const MANIFEST = 'sounds.json';
export const PRESETS_FILE = 'vagverk-presets.json';
export const MANIFEST_APP = 'vagverk-sounds';

const MAX_WAVE_FILES = 100;
const MAX_WAVE_SECONDS = 60;
const NO_PITCH_MIDI = 36;
const CHAIN_COUNTS = [2, 4, 8, 16, 32, 64] as const;
const MAX_CHAIN = 64;

export type AudioKind = 'single' | 'loop' | 'table' | 'hit' | 'octave' | 'chain';

export interface AudioInfo {
  path: string;
  kind: AudioKind;
  midi: number;
  sampleRate: number;
  channels: number;
  bits: number;
  format: 'pcm' | 'float';
  frames: number;
  peak: number;
}

export interface SoundInfo {
  name: string;
  entry: string;
  kind: 'wave' | 'hit';
  files: string[];
  measures: Measures;
  words: string;
  link: string | null;
  recipe: string;
}

export interface Manifest {
  app: typeof MANIFEST_APP;
  version: 1;
  set: unknown;
  sounds: SoundInfo[];
  audio: AudioInfo[];
  notes: MakeReport['notes'];
  files: string[];
}

export interface MakeReport {
  out: string;
  sounds: number;
  files: number;
  notes: { entry: string; message: string }[];
}

export interface MakeContext {
  cwd: string;
  progress?: (message: string) => void;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A folder name; long names are cut so that the file system takes them. */
function slug(name: string, taken?: Set<string>): string {
  return entrySlug(name.slice(0, 60), taken);
}

export function isInside(folder: string, path: string): boolean {
  return path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`);
}

function readJson(path: string): unknown {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new InputError(`Cannot read ${path}.`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new InputError(`${path} is not valid JSON: ${(error as Error).message}`);
  }
}

export function readManifest(folder: string): Manifest {
  const path = join(folder, MANIFEST);
  if (!existsSync(path)) throw new InputError(`${folder} has no ${MANIFEST}.`);
  const data = readJson(path);
  if (
    !isObject(data) ||
    data.app !== MANIFEST_APP ||
    !Array.isArray(data.files) ||
    !Array.isArray(data.sounds) ||
    !Array.isArray(data.audio)
  ) {
    throw new InputError(`${path} was not written by this tool.`);
  }
  return data as unknown as Manifest;
}

function rawSet(args: MakeArgs, cwd: string): { raw: unknown; base: string } {
  if (args.setFile === null) {
    if (Object.keys(args.entry).filter((key) => key !== 'name').length === 0) {
      throw new InputError('Give a set file, or flags for one entry such as --style or --hits.');
    }
    return { raw: { ...args.top, sounds: [args.entry] }, base: cwd };
  }
  const path = resolve(cwd, args.setFile);
  const file = readJson(path);
  if (!isObject(file)) return { raw: file, base: dirname(path) };
  const raw: Record<string, unknown> = { ...file };
  // A key or octave flag must not lose to the file's note number.
  if ('key' in args.top || 'octave' in args.top) delete raw.midi;
  return { raw: { ...raw, ...args.top }, base: dirname(path) };
}

function wavFiles(wave: string | readonly string[], base: string): string[] {
  const files = (typeof wave === 'string' ? [wave] : wave).flatMap((given) => {
    const path = resolve(base, given);
    if (!existsSync(path)) throw new InputError(`No such file or folder: ${path}`);
    if (statSync(path).isDirectory()) {
      const found = readdirSync(path, { withFileTypes: true })
        .filter((item) => !item.isDirectory() && extname(item.name).toLowerCase() === '.wav')
        .map((item) => join(path, item.name))
        .sort();
      if (found.length === 0) throw new InputError(`No .wav files in ${path}.`);
      return found;
    }
    if (extname(path).toLowerCase() !== '.wav') throw new InputError(`Not a .wav file: ${path}`);
    return [path];
  });
  if (files.length > MAX_WAVE_FILES) {
    throw new InputError(`${files.length} recordings is too many. The limit is ${MAX_WAVE_FILES}.`);
  }
  return files;
}

function ownCycles(path: string, count: number): { own: string; pitched: boolean } {
  let decoded: ReturnType<typeof decodeWav>;
  try {
    decoded = decodeWav(readFileSync(path));
  } catch (error) {
    throw new InputError(`${path}: ${(error as Error).message}`);
  }
  const { channels, sampleRate } = decoded;
  const length = Math.min(channels[0]!.length, MAX_WAVE_SECONDS * sampleRate);
  const mono = new Float32Array(length);
  for (const channel of channels) {
    for (let n = 0; n < length; n++) mono[n] = mono[n]! + channel[n]! / channels.length;
  }
  const guess = detectPitch(mono, sampleRate);
  const hz = guess?.hz ?? midiToHz(NO_PITCH_MIDI);
  const cycles = extractCycles(mono, sampleRate, { hz, ...trimSilence(mono), count });
  const own = encodeCycles(cycles);
  if (own === null) throw new InputError(`${path}: no sound to take a wave from.`);
  return { own, pitched: guess !== null };
}

function loadWaves(set: SoundSet, base: string) {
  const waves = new Map<string, string[]>();
  const notes: { entry: number; message: string }[] = [];
  set.sounds.forEach((entry, i) => {
    if (!('wave' in entry) || entry.wave === undefined) return;
    const count = entry.wavetable ? MAX_CYCLES : 1;
    waves.set(
      `sounds[${i}]`,
      wavFiles(entry.wave, base).map((path) => {
        const { own, pitched } = ownCycles(path, count);
        if (!pitched) {
          notes.push({ entry: i, message: `${basename(path)} has no clear pitch; used C3.` });
        }
        return own;
      }),
    );
  });
  return { waves, notes };
}

interface Output {
  files: Map<string, Uint8Array>;
  audio: AudioInfo[];
  stems: Map<string, Map<string, number>>;
}

function claim(output: Output, folder: string, stem: string): string {
  const seen = output.stems.get(folder) ?? new Map<string, number>();
  output.stems.set(folder, seen);
  return uniqueStem(stem, seen);
}

function addAudio(
  output: Output,
  path: string,
  bytes: Uint8Array,
  kind: AudioKind,
  midi: number,
): string {
  const { sampleRate, channels, bits, format } = decodeWav(bytes);
  let peak = 0;
  for (const channel of channels) for (const v of channel) peak = Math.max(peak, Math.abs(v));
  output.files.set(path, bytes);
  output.audio.push({
    path,
    kind,
    midi,
    sampleRate,
    channels: channels.length,
    bits,
    format,
    frames: channels[0]!.length,
    peak,
  });
  return path;
}

function folderFor(id: TargetId, entry: string, table: boolean): string {
  if (id === 'custom') return entry;
  const { folder } = TARGETS[id];
  if (id === 'digitakt2') return `${folder}/${entry}`;
  return `${folder}/${table ? 'Wavetables' : 'Samples'}/${entry}`;
}

function writeSound(
  output: Output,
  made: Made,
  targets: readonly TargetId[],
  entry: string,
): string[] {
  const files: string[] = [];
  const put = (folder: string, stem: string, bytes: Uint8Array, kind: AudioKind, midi: number) => {
    const path = `${folder}/${claim(output, folder, stem)}.wav`;
    files.push(addAudio(output, path, bytes, kind, midi));
  };

  if (made.kind === 'hit') {
    const { shot, recipe } = made;
    for (const id of targets) {
      const { bytes } = exportShot(shot, recipe, id, DEFAULT_CUSTOM);
      put(folderFor(id, entry, false), shotStem(shot, recipe), bytes, 'hit', shot.midi);
    }
    return files;
  }

  const { sound } = made;
  const { midi } = sound.recipe;
  const stacked = isStacked(sound.stack ?? NO_STACK);
  const moving = !stacked && isMoving(sound.table);
  const tones = moving ? soundWaves(sound) : [];
  const loops = new Map<string, LongLoop>();
  for (const id of targets) {
    const folder = folderFor(id, entry, moving);
    const format = id === 'custom' ? DEFAULT_CUSTOM : TARGETS[id].format;
    if (stacked) {
      const stereo = stackFormat(id, DEFAULT_CUSTOM);
      const key = `${stereo.sampleRate}|${stereo.level}`;
      const loop = loops.get(key) ?? renderLong(sound, stereo.sampleRate, stereo.level);
      loops.set(key, loop);
      put(folder, stackStem(sound), encodeLong(loop, midi, stereo), 'loop', midi);
    } else if (moving) {
      const { bytes } = encodeWaves(tones, midi, id, DEFAULT_TABLE_OPTIONS, DEFAULT_CUSTOM);
      put(folder, tableStem(sound, id, DEFAULT_TABLE_OPTIONS), bytes, 'table', midi);
    } else {
      const file = exportSingle(sound.recipe, format);
      put(folder, file.name.slice(0, -'.wav'.length), file.bytes, 'single', midi);
    }
  }

  if (made.octaves && targets.includes('tonverk')) {
    const zip = exportOctaves(sound);
    const root = 'Tonverk/Multi-sampled instruments';
    const folder = claim(output, root, zip.name.slice(0, -'.zip'.length));
    for (const [name, bytes] of Object.entries(unzipSync(zip.bytes))) {
      if (name === 'README.txt') continue;
      const path = `${root}/${folder}/${basename(name)}`;
      const note = /_m(\d+)\.wav$/.exec(name);
      if (note) files.push(addAudio(output, path, bytes, 'octave', Number(note[1])));
      else {
        output.files.set(path, bytes);
        files.push(path);
      }
    }
  }
  return files;
}

interface Chain {
  entry: string;
  target: TargetId;
  path: string;
  sounds: number;
  slices: number;
  kind: Made['kind'];
}

/** Whether the sound moves over a table without being a loop. */
function isTable(made: Made): boolean {
  if (made.kind === 'hit') return false;
  return !isStacked(made.sound.stack ?? NO_STACK) && isMoving(made.sound.table);
}

/** Whether a chain, which holds only single waves and hits, can carry the sound as it is. */
function fitsChain(made: Made): boolean {
  if (made.kind === 'hit') return true;
  return !isStacked(made.sound.stack ?? NO_STACK) && !isMoving(made.sound.table);
}

function writeChain(
  output: Output,
  made: readonly Made[],
  targets: readonly TargetId[],
  entry: string,
  name: string,
): Chain[] {
  const used = made.slice(0, MAX_CHAIN);
  const waves = used.flatMap((m) => (m.kind === 'wave' ? [m.sound.recipe] : []));
  const hits = used.flatMap((m) => (m.kind === 'hit' ? [m] : []));
  const slices = CHAIN_COUNTS.find((n) => n >= used.length)!;
  const chains: Chain[] = [];
  const add = (target: TargetId, path: string, bytes: Uint8Array, midi: number) => {
    addAudio(output, path, bytes, 'chain', midi);
    const kind = used[0]!.kind;
    chains.push({ entry: name, target, path, sounds: used.length, slices, kind });
  };
  for (const id of targets) {
    if (waves.length > 0) {
      const file = exportChain(waves, id, DEFAULT_TABLE_OPTIONS, DEFAULT_CUSTOM);
      const folder = folderFor(id, entry, true);
      const stem = claim(output, folder, file.name.slice(0, -'.wav'.length));
      add(id, `${folder}/${stem}.wav`, file.bytes, waves[0]!.midi);
    }
    if (hits.length > 0) {
      const format = id === 'custom' ? DEFAULT_CUSTOM : TARGETS[id].format;
      const list = Array.from({ length: slices }, (_, i) => hits[i % hits.length]!);
      const rendered = list.map((m) => renderShot(m.shot, m.recipe, format.sampleRate));
      const slice = Math.max(...rendered.map((hit) => hit.length));
      const chain = new Float64Array(slice * slices);
      rendered.forEach((hit, i) => {
        chain.set(hit, i * slice);
      });
      const hash = hashText(list.map((m) => shotStem(m.shot, m.recipe)).join('|'));
      const folder = folderFor(id, entry, false);
      const stem = claim(output, folder, `kit_ch${slices}_${hash}`);
      add(id, `${folder}/${stem}.wav`, encodeHit(chain, format), list[0]!.shot.midi);
    }
  }
  return chains;
}

function presetFor(made: Made, id: string): UserPreset {
  const wave = made.kind === 'wave' ? made.sound : null;
  return {
    id,
    name: made.name,
    tags: [],
    favourite: false,
    createdAt: 0,
    style: wave?.style ?? 'acid',
    recipe: made.kind === 'wave' ? made.sound.recipe : made.recipe,
    locks: [],
    table: wave?.table ?? NO_TABLE,
    stack: wave?.stack ?? NO_STACK,
    shot: made.kind === 'hit' ? made.shot : null,
  };
}

function setupSteps(
  made: readonly Made[],
  targets: readonly TargetId[],
  chains: readonly Chain[],
): string[] {
  const waves = made.flatMap((m) => (m.kind === 'wave' ? [m] : []));
  const stacked = waves.filter((m) => isStacked(m.sound.stack ?? NO_STACK));
  const moving = waves.filter(
    (m) => !isStacked(m.sound.stack ?? NO_STACK) && isMoving(m.sound.table),
  );
  const counts = [...new Set(moving.map((m) => m.sound.table.waves))];
  const sections: string[] = [];
  const add = (title: string, steps: readonly string[]) => {
    sections.push('', `### ${title}`, '', ...steps.map((step, i) => `${i + 1}. ${step}`));
  };
  for (const id of targets) {
    if (id === 'custom') continue;
    const { label, setup } = TARGETS[id];
    if (waves.length > stacked.length + moving.length) add(`${label}, single waves`, setup);
    if (stacked.length > 0) add(`${label}, loops`, loopSetup(id));
    for (const count of counts) add(`${label}, ${count} waves`, tableSetup(id, count));
    if (waves.length < made.length) add(`${label}, hits`, shotSetup(id));
    if (id === 'tonverk' && waves.some((m) => m.octaves)) {
      add(`${label}, multi-sampled instruments`, OCTAVE_SETUP);
    }
    const seen = new Set<string>();
    for (const { target, kind, slices } of chains) {
      if (target !== id || seen.has(`${kind}${slices}`)) continue;
      seen.add(`${kind}${slices}`);
      if (kind === 'wave') add(`${label}, chain of ${slices} waves`, tableSetup(id, slices));
      else add(`${label}, chain of ${slices} hits`, chainSetup(id, slices));
    }
  }
  return sections;
}

function cell(text: string): string {
  return text.replaceAll('|', '\\|').replace(/\s+/g, ' ');
}

function chainLines(chains: readonly Chain[]): string[] {
  const entries = [...new Set(chains.map((chain) => chain.entry))];
  return entries.flatMap((entry) => [
    '',
    `### ${cell(entry)}`,
    '',
    ...chains
      .filter((chain) => chain.entry === entry)
      .map(({ target, path, sounds, slices }) => {
        const label = target === 'custom' ? 'Custom' : TARGETS[target].label;
        const count = `${sounds} ${sounds === 1 ? 'sound' : 'sounds'} in ${slices} slices`;
        return `- ${label}: ${path} (${count})`;
      }),
  ]);
}

function readme(
  name: string,
  sounds: readonly SoundInfo[],
  notes: MakeReport['notes'],
  chains: readonly Chain[],
  setup: readonly string[],
): string {
  return [
    `# ${cell(name)}`,
    '',
    '| Name | Words | Files | Listen |',
    '| --- | --- | --- | --- |',
    ...sounds.map((sound) => {
      const link =
        sound.link === null ? 'load it from vagverk-presets.json' : `[Listen](${sound.link})`;
      return `| ${cell(sound.name)} | ${sound.words} | ${sound.files.join('<br>')} | ${link} |`;
    }),
    ...(notes.length > 0
      ? ['', '## Notes', '', ...notes.map((n) => `- ${cell(n.entry)}: ${n.message}`)]
      : []),
    ...(chains.length > 0 ? ['', '## Chains', ...chainLines(chains)] : []),
    ...(setup.length > 0 ? ['', '## Setup', ...setup] : []),
    '',
  ].join('\n');
}

/** The files an earlier run listed, each checked to be a plain path inside the folder. */
function earlierFiles(out: string): Set<string> {
  if (!existsSync(join(out, MANIFEST))) return new Set();
  const files = new Set<string>();
  for (const file of readManifest(out).files) {
    if (typeof file !== 'string' || isAbsolute(file) || file.split(/[\\/]/).includes('..')) {
      throw new InputError(`${MANIFEST} in ${out} lists a path outside the folder.`);
    }
    const path = resolve(out, file);
    if (!isInside(out, path)) {
      throw new InputError(`${MANIFEST} in ${out} lists a path outside the folder.`);
    }
    if (!existsSync(path)) continue;
    const parent = realpathSync(dirname(path));
    if (parent !== out && !isInside(out, parent)) {
      throw new InputError(`${file} in ${out} leads outside the folder.`);
    }
    if (!lstatSync(path).isDirectory()) files.add(file);
  }
  return files;
}

function checkFolder(out: string, force: boolean): void {
  if (!existsSync(out)) return;
  if (!statSync(out).isDirectory()) throw new InputError(`${out} is not a folder.`);
  if (!force && readdirSync(out).length > 0) {
    throw new InputError(
      `${out} is not empty. Choose another --out, or use --force to replace an earlier run.`,
    );
  }
}

function checkFree(out: string, path: string, earlier: ReadonlySet<string>): void {
  const parts = path.split('/');
  let at = out;
  for (const [i, part] of parts.entries()) {
    at = join(at, part);
    const found = lstatSync(at, { throwIfNoEntry: false });
    if (!found) return;
    const last = i === parts.length - 1;
    if (last ? !earlier.has(path) : !found.isDirectory()) {
      throw new InputError(`Would overwrite ${at}, which this tool did not make.`);
    }
  }
}

function writeAll(folder: string, files: ReadonlyMap<string, Uint8Array>): void {
  for (const [path, bytes] of files) {
    const target = resolve(folder, path);
    if (!isInside(folder, target)) throw new Error(`Refusing to write outside: ${path}`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes, { flag: 'wx' });
  }
}

function pruneEmpty(out: string, paths: Iterable<string>): void {
  for (const path of paths) {
    let folder = dirname(resolve(out, path));
    while (isInside(out, folder) && existsSync(folder) && readdirSync(folder).length === 0) {
      rmdirSync(folder);
      folder = dirname(folder);
    }
  }
}

/** Builds everything beside the folder first, so that a failure leaves it as it was. */
function place(folder: string, files: ReadonlyMap<string, Uint8Array>, force: boolean): void {
  checkFolder(folder, force);
  const existed = existsSync(folder);
  const out = existed ? realpathSync(folder) : folder;
  const earlier = existed && force ? earlierFiles(out) : new Set<string>();
  if (existed) for (const path of files.keys()) checkFree(out, path, earlier);

  mkdirSync(dirname(out), { recursive: true });
  const fresh = mkdtempSync(join(dirname(out), '.vagverk-new-'));
  let old: string | null = null;
  try {
    writeAll(fresh, files);
    if (!existed) {
      renameSync(fresh, out);
      return;
    }
    old = mkdtempSync(join(dirname(out), '.vagverk-old-'));
    const removed: string[] = [];
    const added: string[] = [];
    const move = (from: string, to: string, path: string) => {
      mkdirSync(dirname(resolve(to, path)), { recursive: true });
      renameSync(resolve(from, path), resolve(to, path));
    };
    try {
      for (const path of earlier) {
        move(out, old, path);
        removed.push(path);
      }
      for (const path of files.keys()) {
        move(fresh, out, path);
        added.push(path);
      }
    } catch (error) {
      for (const path of added) rmSync(resolve(out, path));
      for (const path of removed) move(old, out, path);
      pruneEmpty(out, added);
      throw error;
    }
    pruneEmpty(out, removed);
    rmSync(old, { recursive: true, force: true });
  } finally {
    rmSync(fresh, { recursive: true, force: true });
    // Left in place if anything could not be put back.
    if (old && existsSync(old) && readdirSync(old).length === 0) rmdirSync(old);
  }
}

export function makeFolder(args: MakeArgs, context: MakeContext): MakeReport {
  const progress = context.progress ?? (() => {});
  const { raw, base } = rawSet(args, context.cwd);
  const parsed = parseSet(raw);
  if (!parsed.ok) {
    throw new InputError(
      'The set has errors.',
      parsed.errors.map((e) => (e.path ? `${e.path}: ${e.message}` : e.message)),
    );
  }
  const { set } = parsed;
  const out = resolve(context.cwd, args.out ?? join('sounds', slug(set.name)));
  checkFolder(out, args.force);

  const loaded = loadWaves(set, base);
  progress('Making sounds...');
  const result = makeSet(set, loaded.waves);
  if (result.made.length === 0) {
    throw new InputError(
      'Nothing could be made.',
      result.notes.map((n) => `sounds[${n.entry}]: ${n.message}`),
    );
  }

  const targets: readonly TargetId[] =
    set.target === 'both' ? ['digitakt2', 'tonverk'] : [set.target];
  const output: Output = { files: new Map(), audio: [], stems: new Map() };
  const entryName = (i: number) => set.sounds[i]!.name;
  const taken = new Set<string>();
  const slugs = set.sounds.map((entry) => slug(entry.name, taken));
  const notes = [...loaded.notes, ...result.notes].map((n) => ({
    entry: entryName(n.entry),
    message: n.message,
  }));
  set.sounds.forEach((entry, i) => {
    if ('octaves' in entry && entry.octaves && !targets.includes('tonverk')) {
      notes.push({ entry: entryName(i), message: 'Octaves are only written for Tonverk.' });
    }
  });
  const presets: UserPreset[] = [];
  const sounds = result.made.map((made, i): SoundInfo => {
    const entry = entryName(made.entry);
    const files = writeSound(output, made, targets, slugs[made.entry]!);
    const measures =
      made.kind === 'wave' ? measureWave(made.sound) : measureHit(made.shot, made.recipe);
    const recipe = made.kind === 'wave' ? hashSound(made.sound) : hashShot(made.shot, made.recipe);
    const preset = presetFor(
      made,
      `sounds-${hashText(`${set.name}|${entry}`)}-${made.entry}-${made.index}-${recipe}`,
    );
    presets.push(preset);
    const { name, style, table, stack, shot } = preset;
    const link = shareUrl({
      name,
      style,
      recipe: preset.recipe,
      table,
      stack,
      ...(shot ? { shot } : {}),
    });
    progress(`${i + 1}/${result.made.length} ${made.name}`);
    return {
      name: made.name,
      entry,
      kind: made.kind,
      files,
      measures,
      words: describeMeasures(measures, made.kind),
      link,
      recipe,
    };
  });

  const chains: Chain[] = [];
  set.sounds.forEach((entry, i) => {
    const made = result.made.filter((m) => m.entry === i);
    const note = (message: string) => notes.push({ entry: entryName(i), message });
    // Stacked sounds keep their movement in the octave set; still ones have none to lose.
    if ('octaves' in entry && entry.octaves && targets.includes('tonverk') && made.some(isTable)) {
      note(
        'For sounds that move without thick or chord, the octave set holds the first wave only, without movement.',
      );
    }
    if (!entry.chain || made.length === 0) return;
    const plain = made.filter(fitsChain);
    if (plain.length === 0) {
      note('No chain: a chain holds single waves, and these sounds move or are loops.');
      return;
    }
    const left = made.length - plain.length;
    if (left > 0) {
      note(
        `The chain leaves out ${left} of ${made.length} sounds: it holds single waves, and these move or are loops.`,
      );
    }
    if (plain.length > MAX_CHAIN) note(`The chain holds the first ${MAX_CHAIN} only.`);
    chains.push(...writeChain(output, plain, targets, slugs[i]!, entry.name));
  });

  output.files.set(PRESETS_FILE, strToU8(serialisePresets(presets)));
  output.files.set(
    'README.md',
    strToU8(readme(set.name, sounds, notes, chains, setupSteps(result.made, targets, chains))),
  );
  const manifest: Manifest = {
    app: MANIFEST_APP,
    version: 1,
    set: raw,
    sounds,
    audio: output.audio,
    notes,
    files: [...output.files.keys(), MANIFEST],
  };
  output.files.set(MANIFEST, strToU8(`${JSON.stringify(manifest, null, 2)}\n`));

  progress(`Writing ${output.files.size} files...`);
  place(out, output.files, args.force);
  return { out, sounds: sounds.length, files: output.files.size, notes };
}

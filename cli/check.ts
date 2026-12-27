import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { DecodedWav } from '../src/export/wav-read.ts';
import { decodeWav } from '../src/export/wav-read.ts';
import { centsBetween, midiToHz } from '../src/model/pitch.ts';
import { parsePresets } from '../src/state/presets.ts';
import { shareUrl } from '../src/state/share.ts';
import { InputError } from './args.ts';
import type { AudioInfo } from './write.ts';
import { isInside, readManifest } from './write.ts';

const SILENT = 0.001;
const MAX_DC = 0.02;
const MAX_HIT_DC = 0.1;
const MAX_CENTS = 5;

export interface CheckReport {
  folder: string;
  files: number;
  problems: { file: string; message: string }[];
}

/** The amplitude of the loop's harmonic k, as a cosine and sine pair. */
function bin(x: Float32Array, k: number): [number, number] {
  let re = 0;
  let im = 0;
  for (let n = 0; n < x.length; n++) {
    const angle = (2 * Math.PI * ((k * n) % x.length)) / x.length;
    re += x[n]! * Math.cos(angle);
    im += x[n]! * Math.sin(angle);
  }
  return [(2 * re) / x.length, (2 * im) / x.length];
}

/** Times the zero crossings of what lies around the fundamental of a looped single wave. */
function tuning(x: Float32Array, sampleRate: number, midi: number, peak: number): string | null {
  const target = midiToHz(midi);
  const cycles = Math.max(1, Math.round((x.length * target) / sampleRate));
  const low = new Float64Array(x.length);
  let strongest = 0;
  for (let k = 1; k <= Math.floor(1.5 * cycles); k++) {
    const [re, im] = bin(x, k);
    strongest = Math.max(strongest, Math.hypot(re, im));
    for (let n = 0; n < x.length; n++) {
      const angle = (2 * Math.PI * ((k * n) % x.length)) / x.length;
      low[n] = low[n]! + re * Math.cos(angle) + im * Math.sin(angle);
    }
  }
  // A wave with next to no fundamental has nothing to time.
  if (strongest < 0.02 * peak) return null;
  let crossings = 0;
  for (let n = 0; n < x.length; n++) {
    if (low[n]! <= 0 && low[(n + 1) % x.length]! > 0) crossings++;
  }
  const cents =
    crossings === 0 ? Infinity : centsBetween((crossings * sampleRate) / x.length, target);
  return Math.abs(cents) <= MAX_CENTS
    ? null
    : `Out of tune: ${crossings} cycles in ${x.length} samples, expected ${cycles}.`;
}

function audioProblems(wav: DecodedWav, info: AudioInfo): string[] {
  const problems: string[] = [];
  const header = [
    ['sample rate', wav.sampleRate, info.sampleRate],
    ['channels', wav.channels.length, info.channels],
    ['bits', wav.bits, info.bits],
    ['format', wav.format, info.format],
    ['length', wav.channels[0]!.length, info.frames],
  ] as const;
  for (const [label, found, wanted] of header) {
    if (found !== wanted) problems.push(`Wrong ${label}: ${found}, expected ${wanted}.`);
  }

  const sized = info.kind === 'table' || info.kind === 'chain';
  const size = sized ? /_wt(\d+)r?\.wav$/.exec(info.path)?.[1] : undefined;
  const length = wav.channels[0]!.length;
  if (size && length % Number(size) !== 0) {
    problems.push(`Length ${length} is not a multiple of the wave size ${size}.`);
  }

  let peak = 0;
  for (const x of wav.channels) for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (!(peak >= SILENT)) return [...problems, 'Silent.'];
  if (peak > 1) problems.push(`Peaks above full scale: ${peak.toFixed(3)}.`);
  if (Math.abs(peak - info.peak) > 0.01) {
    problems.push(`Peak is ${peak.toFixed(3)}, expected ${info.peak.toFixed(3)}.`);
  }

  const maxDc = info.kind === 'hit' || info.kind === 'chain' ? MAX_HIT_DC : MAX_DC;
  const loops = info.kind === 'single' || info.kind === 'loop' || info.kind === 'octave';
  for (const x of wav.channels) {
    let sum = 0;
    let step = 0;
    for (let n = 0; n < x.length; n++) {
      sum += x[n]!;
      if (n > 0) step = Math.max(step, Math.abs(x[n]! - x[n - 1]!));
    }
    if (Math.abs(sum / x.length) > maxDc) problems.push('DC offset.');
    const join = Math.abs(x[0]! - x[x.length - 1]!);
    if (loops && join > 1.2 * step + 0.01) problems.push('The loop does not join cleanly.');
  }
  if (info.kind === 'single') {
    const off = tuning(wav.channels[0]!, wav.sampleRate, info.midi, peak);
    if (off) problems.push(off);
  }
  return [...new Set(problems)];
}

function folderAt(cwd: string, path: string): string {
  const folder = resolve(cwd, path);
  if (!existsSync(folder) || !statSync(folder).isDirectory()) {
    throw new InputError(`No such folder: ${folder}`);
  }
  return folder;
}

export function checkSounds(path: string, cwd: string): CheckReport {
  const folder = folderAt(cwd, path);
  const manifest = readManifest(folder);
  const problems: CheckReport['problems'] = [];
  const listed = new Set(manifest.files);
  for (const file of listed) {
    const full = resolve(folder, file);
    if (!isInside(folder, full)) problems.push({ file, message: 'Listed outside the folder.' });
    else if (!existsSync(full)) problems.push({ file, message: 'Missing.' });
  }
  for (const info of manifest.audio) {
    const full = resolve(folder, info.path);
    if (!isInside(folder, full) || !existsSync(full)) continue;
    let found: string[];
    try {
      found = audioProblems(decodeWav(readFileSync(full)), info);
    } catch (error) {
      found = [(error as Error).message];
    }
    problems.push(...found.map((message) => ({ file: info.path, message })));
  }
  for (const item of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (item.isDirectory() || item.name === '.DS_Store') continue;
    const file = relative(folder, join(item.parentPath, item.name)).split(sep).join('/');
    if (!listed.has(file)) problems.push({ file, message: 'Not listed in sounds.json.' });
  }
  return { folder, files: listed.size, problems };
}

export function soundLinks(path: string, cwd: string): { name: string; link: string | null }[] {
  const full = resolve(cwd, path);
  if (!existsSync(full)) throw new InputError(`No such file or folder: ${full}`);
  if (statSync(full).isDirectory()) {
    return readManifest(full).sounds.map(({ name, link }) => ({ name, link }));
  }
  const presets = parsePresets(readFileSync(full, 'utf8'));
  if (presets.length === 0) throw new InputError(`No presets in ${full}.`);
  return presets.map(({ name, style, recipe, table, stack, shot }) => ({
    name,
    link: shareUrl({ name, style, recipe, table, stack, ...(shot ? { shot } : {}) }),
  }));
}

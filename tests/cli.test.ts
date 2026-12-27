import { execFile } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCommand } from '../cli/args.ts';
import { checkSounds, soundLinks } from '../cli/check.ts';
import { describeData, MEANINGS } from '../cli/describe.ts';
import type { Manifest } from '../cli/write.ts';
import { makeFolder } from '../cli/write.ts';
import { HIT_FIELDS, SET_FIELDS, WAVE_FIELDS } from '../src/batch/set.ts';
import { encodeWav } from '../src/export/wav.ts';
import { decodeWav } from '../src/export/wav-read.ts';
import { FX_FITS } from '../src/model/fx-fit.ts';
import { MACRO_IDS, PARAM_IDS } from '../src/model/recipe.ts';
import { SHOT_PARAMS } from '../src/model/shot.ts';
import { CHORD_IDS } from '../src/model/stack.ts';
import { parsePresets } from '../src/state/presets.ts';

const script = join(import.meta.dirname, '..', 'cli', 'vagverk.ts');
const root = mkdtempSync(join(tmpdir(), 'vagverk-test-'));
const at = (...parts: string[]) => join(root, ...parts);

const SET = {
  name: 'Test Set',
  target: 'both',
  seed: 5,
  sounds: [
    { name: 'Stabs', style: 'stab', count: 2, amount: 'wild' },
    { name: 'Pad', chord: 'min7', seconds: 1, octaves: true },
    { name: 'Sweep', style: 'acid', motion: 0.8, waves: 4 },
    { name: 'Hats', hits: 'hat', count: 2, amount: 'wild', chain: true },
  ],
};

function make(...argv: string[]) {
  const command = parseCommand(['make', ...argv]);
  if (command.command !== 'make') throw new Error('Not a make command');
  return makeFolder(command, { cwd: root });
}

function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((item) => !item.isDirectory())
    .map((item) => relative(folder, join(item.parentPath, item.name)).split(sep).join('/'))
    .sort();
}

function manifest(folder: string): Manifest {
  return JSON.parse(readFileSync(join(folder, 'sounds.json'), 'utf8')) as Manifest;
}

async function cli(args: string[], cwd = root) {
  try {
    const done = await promisify(execFile)(process.execPath, [script, ...args], { cwd });
    return { code: 0, stdout: done.stdout, stderr: done.stderr };
  } catch (error) {
    return error as unknown as { code: number; stdout: string; stderr: string };
  }
}

beforeAll(() => {
  writeFileSync(at('set.json'), JSON.stringify(SET));
  make('set.json', '--out', 'full');
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('make', () => {
  it('lays out the folder by device and kind', () => {
    const folders = new Map<string, number>();
    for (const file of filesIn(at('full'))) {
      const folder = dirname(file).replace(/(instruments)\/.*/, '$1');
      folders.set(folder, (folders.get(folder) ?? 0) + 1);
    }
    expect(Object.fromEntries(folders)).toEqual({
      '.': 3,
      'Digitakt II/hats': 3,
      'Digitakt II/pad': 1,
      'Digitakt II/stabs': 2,
      'Digitakt II/sweep': 1,
      // Seven octaves and the .sfz file.
      'Tonverk/Multi-sampled instruments': 8,
      'Tonverk/Samples/hats': 3,
      'Tonverk/Samples/pad': 1,
      'Tonverk/Samples/stabs': 2,
      'Tonverk/Wavetables/sweep': 1,
    });
  });

  it("writes WAVs in the devices' formats", () => {
    for (const file of filesIn(at('full')).filter((f) => f.endsWith('.wav'))) {
      const wav = decodeWav(readFileSync(at('full', file)));
      const digitakt = file.startsWith('Digitakt II/');
      expect([wav.sampleRate, wav.bits, wav.format], file).toEqual(
        digitakt ? [48000, 16, 'pcm'] : [48000, 32, 'float'],
      );
      const stereo = /\/pad\/|instruments\//.test(file);
      expect(wav.channels.length, file).toBe(stereo ? 2 : 1);
    }
  });

  it('writes presets and lists every file', () => {
    const presets = parsePresets(readFileSync(at('full', 'vagverk-presets.json'), 'utf8'));
    expect(presets).toHaveLength(6);
    const made = manifest(at('full'));
    expect(made.sounds).toHaveLength(6);
    expect([...made.files].sort()).toEqual(filesIn(at('full')));
    expect(soundLinks('full', root)).toHaveLength(6);
    expect(soundLinks(join('full', 'vagverk-presets.json'), root)).toHaveLength(6);
  });

  it('gives the same WAVs every time', () => {
    make('set.json', '--out', 'again');
    expect(filesIn(at('again'))).toEqual(filesIn(at('full')));
    for (const file of filesIn(at('full')).filter((f) => f.endsWith('.wav'))) {
      expect(readFileSync(at('again', file)).equals(readFileSync(at('full', file))), file).toBe(
        true,
      );
    }
  });

  it('makes one entry from flags', () => {
    const report = make('--style', 'acid', '--name', 'From Flags', '--target', 'digitakt2');
    expect(report.out).toBe(at('sounds', 'from-flags'));
    expect(report.sounds).toBe(1);
    expect(existsSync(join(report.out, 'Digitakt II', 'from-flags'))).toBe(true);
    expect(existsSync(join(report.out, 'Tonverk'))).toBe(false);
  });

  it('replaces only its own files, and only when forced', () => {
    const flags = ['--style', 'sub', '--target', 'digitakt2', '--out', 'kept'];
    make(...flags);
    const before = manifest(at('kept')).files;
    writeFileSync(at('kept', 'mine.txt'), 'mine');
    expect(() => make(...flags)).toThrow('not empty');
    make('--style', 'stab', '--target', 'digitakt2', '--out', 'kept', '--force');
    expect(readFileSync(at('kept', 'mine.txt'), 'utf8')).toBe('mine');
    const after = manifest(at('kept')).files;
    for (const file of before.filter((f) => !after.includes(f))) {
      expect(existsSync(at('kept', file)), file).toBe(false);
    }
    expect(filesIn(at('kept'))).toEqual([...after, 'mine.txt'].sort());
    expect(readdirSync(root).filter((name) => name.startsWith('.vagverk'))).toEqual([]);
  });

  it('takes waves from a folder of recordings', () => {
    mkdirSync(at('input', 'recordings'), { recursive: true });
    const tone = (hz: number, shape: (p: number) => number) =>
      encodeWav(
        Float64Array.from({ length: 22050 }, (_, n) => 0.8 * shape((n * hz) / 44100)),
        { sampleRate: 44100, format: 'pcm16', channels: 1 },
      );
    writeFileSync(
      at('input', 'recordings', 'a.wav'),
      tone(220, (p) => Math.sin(2 * Math.PI * p)),
    );
    writeFileSync(
      at('input', 'recordings', 'b.wav'),
      tone(110, (p) => 2 * (p % 1) - 1),
    );
    writeFileSync(
      at('input', 'set.json'),
      JSON.stringify({ sounds: [{ wave: 'recordings/', amount: 'none' }] }),
    );
    expect(make(join('input', 'set.json'), '--out', 'recorded').sounds).toBe(2);
    expect(checkSounds('recorded', root).problems).toEqual([]);
  });
});

describe('chains, octaves and pitch', () => {
  function makeFrom(out: string, set: object) {
    writeFileSync(at(`${out}.json`), JSON.stringify({ target: 'both', ...set }));
    const report = make(`${out}.json`, '--out', out);
    return {
      messages: report.notes.map((note) => note.message),
      made: manifest(at(out)),
      readme: readFileSync(at(out, 'README.md'), 'utf8'),
    };
  }
  const chainsIn = (made: Manifest) => made.audio.filter((a) => a.kind === 'chain');

  it('writes no chain of loops or moving sounds', () => {
    const { messages, made, readme } = makeFrom('unchained', {
      sounds: [
        { name: 'Pad', chord: 'min7', seconds: 1, chain: true },
        { name: 'Sweep', motion: 0.8, waves: 4, chain: true },
      ],
    });
    const note = 'No chain: a chain holds single waves, and these sounds move or are loops.';
    expect(messages.filter((message) => message === note)).toHaveLength(2);
    expect(made.notes.map((n) => n.message)).toEqual(messages);
    expect(readme).toContain(note);
    expect(chainsIn(made)).toEqual([]);
  });

  it('chains the plain sounds of a mixed entry, and says how to load them', () => {
    const { messages, made, readme } = makeFrom('mixed', {
      sounds: [
        { name: 'Mix', chord: ['none', 'min7'], count: 4, amount: 'wild', seconds: 1, chain: true },
      ],
    });
    expect(messages.join()).toContain('The chain leaves out 2 of 4 sounds');
    const chains = chainsIn(made);
    expect(chains).toHaveLength(2);
    for (const chain of chains) expect(readme).toContain(`${chain.path} (2 sounds in 2 slices)`);
    expect(readme).toContain('Set GRID to 2');
    expect(readme).toContain('Digitakt II, chain of 2 waves');
    expect(readme).toContain('Tonverk, chain of 2 waves');
  });

  it('says that the octave set of a moving sound holds one wave', () => {
    const { messages, readme } = makeFrom('octaves', {
      sounds: [{ name: 'Sweep', motion: 0.8, waves: 4, octaves: true }],
    });
    expect(messages.join()).toContain('the octave set holds the first wave only');
    expect(readme).toContain('the octave set holds the first wave only');
    const loop = makeFrom('loop-octaves', {
      sounds: [{ name: 'Pad', chord: 'min7', seconds: 1, motion: 0.8, octaves: true }],
    });
    expect(loop.messages).toEqual([]);
  });

  it('takes the pitch from the set, the preset or the style', () => {
    const pitches = (out: string, set: object) =>
      makeFrom(out, { target: 'digitakt2', ...set }).made.audio.map((a) => a.midi);
    const sounds = [
      { style: 'stab' },
      { style: 'sub' },
      { preset: 'Dub Chord', seconds: 1 },
      { formula: 'sin(2pi*x)' },
    ];
    expect(pitches('own-notes', { sounds })).toEqual([48, 24, 48, 36]);
    expect(pitches('set-note', { key: 'D', sounds })).toEqual([38, 38, 38, 38]);
  });
});

describe('check', () => {
  it('passes on a fresh set', () => {
    expect(checkSounds('full', root).problems).toEqual([]);
  });

  it('finds truncated, silenced, missing and extra files', () => {
    make('set.json', '--out', 'broken');
    const [first, second, third] = manifest(at('broken')).audio.map((a) => a.path);
    truncateSync(at('broken', first!), 100);
    const bytes = readFileSync(at('broken', second!));
    bytes.fill(0, 44);
    writeFileSync(at('broken', second!), bytes);
    rmSync(at('broken', third!));
    writeFileSync(at('broken', 'extra.txt'), '');
    const found = checkSounds('broken', root).problems.map((p) => `${p.file}: ${p.message}`);
    expect(found).toContain(`${first}: The file is cut short.`);
    expect(found).toContain(`${second}: Silent.`);
    expect(found).toContain(`${third}: Missing.`);
    expect(found).toContain('extra.txt: Not listed in sounds.json.');
  });

  it('finds a wavetable that does not divide into the size in its name', () => {
    make('set.json', '--out', 'missized');
    const made = manifest(at('missized'));
    const table = made.audio.find((a) => a.kind === 'table' && a.path.startsWith('Tonverk/'))!;
    const renamed = table.path.replace(/_wt2048\.wav$/, '_wt3000.wav');
    renameSync(at('missized', table.path), at('missized', renamed));
    made.files[made.files.indexOf(table.path)] = renamed;
    table.path = renamed;
    writeFileSync(at('missized', 'sounds.json'), JSON.stringify(made));
    expect(checkSounds('missized', root).problems).toEqual([
      { file: renamed, message: 'Length 8192 is not a multiple of the wave size 3000.' },
    ]);
  });
});

describe('describe', () => {
  it('has a meaning for everything', () => {
    const complete = (ids: readonly string[], meanings: Record<string, string>) => {
      for (const id of ids) expect(meanings[id], id).toBeTruthy();
    };
    complete(PARAM_IDS, MEANINGS.params);
    complete(MACRO_IDS, MEANINGS.macros);
    complete(CHORD_IDS, MEANINGS.chords);
    complete(SHOT_PARAMS, MEANINGS.hitParams);
    complete([...SET_FIELDS, ...WAVE_FIELDS, ...HIT_FIELDS], MEANINGS.set);
    for (const fit of FX_FITS) expect(fit.hint, fit.id).toBeTruthy();
  });

  it('prints complete JSON and nothing else', async () => {
    const { code, stdout } = await cli(['describe', '--json']);
    expect(code).toBe(0);
    expect(JSON.parse(stdout)).toEqual(JSON.parse(JSON.stringify(describeData(null))));
    expect(Object.keys(JSON.parse(stdout))).toContain('set');
  });
});

describe('the command', () => {
  it('works from another directory, with only JSON on stdout', async () => {
    mkdirSync(at('elsewhere'));
    const made = await cli(['make', '--hits', 'kick', '--out', 'kick', '--json'], at('elsewhere'));
    expect(made.code).toBe(0);
    expect(JSON.parse(made.stdout)).toMatchObject({ ok: true, sounds: 1 });
    const checked = await cli(['check', 'kick', '--json'], at('elsewhere'));
    expect(JSON.parse(checked.stdout)).toMatchObject({ ok: true, problems: [] });
  });

  it('reports every mistake in a set and writes nothing', async () => {
    writeFileSync(
      at('bad.json'),
      JSON.stringify({ tagret: 'both', sounds: [{ params: { cutof: 0.5 } }] }),
    );
    const { code, stderr, stdout } = await cli(['make', 'bad.json', '--out', 'bad']);
    expect(code).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain('tagret');
    expect(stderr).toContain('sounds[0].params.cutof');
    expect(existsSync(at('bad'))).toBe(false);
  });
});

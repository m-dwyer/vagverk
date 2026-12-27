import { describe, expect, it } from 'vitest';
import { entrySlug, parseSet } from '../src/batch/set.ts';

const EXAMPLE = {
  name: 'Warehouse',
  target: 'both',
  seed: 1,
  key: 'A',
  octave: 3,
  sounds: [
    {
      name: 'Dark stab',
      count: 8,
      style: 'stab',
      preset: 'Dub Chord',
      amount: 'mutate',
      source: 'saw',
      macros: { bright: 0.3 },
      params: { cutoff: [0.3, 0.5] },
      lock: ['cutoff'],
      motion: 0.6,
      path: 'return',
      waves: 64,
      morph: 'sweep',
      thick: 0.4,
      chord: 'min7',
      seconds: 4,
      detune: 0.3,
      width: 0.8,
      wander: 0.2,
      sweeps: 1,
      fit: 'filter',
      wavetable: true,
      octaves: false,
      key: 'C',
      octave: 2,
      keep: { brightness: [0.2, 0.5], weight: [0.3, 1] },
      distinct: 0.05,
    },
    { name: 'Kit', hits: 'kit', count: 2 },
    {
      name: 'Hats',
      hits: 'hat',
      count: 8,
      params: { decay: [0.1, 0.3] },
      body: 'sine',
      chain: true,
    },
  ],
};

function errorsOf(json: unknown) {
  const result = parseSet(json);
  return result.ok ? [] : result.errors;
}

describe('parseSet', () => {
  it('reads a full example', () => {
    const result = parseSet(EXAMPLE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.set.midi).toBe(45);
    expect(result.set.sounds).toHaveLength(3);
    expect(result.set.sounds[0]).toMatchObject({ midi: 24, chord: 'min7', preset: 'Dub Chord' });
    expect(result.set.sounds[1]).toMatchObject({ hits: 'kit', setKey: 9 });
  });

  it('collects every mistake with its path', () => {
    const errors = errorsOf({
      nmae: 'x',
      target: 'tonverc',
      seed: -1,
      key: 'H',
      sounds: [
        { params: { cutof: 0.5 } },
        { style: 'stabb', count: 0 },
        { source: ['saw', 'sqare'], chord: [] },
        { params: { cutoff: [0.8, 0.2] }, motion: 2 },
        { amount: 'none', count: 3 },
        { formula: 'sin(', source: 'saw' },
        { wave: 'a.wav', formula: 'x' },
        { hits: 'hatt' },
        { hits: 'kick', motion: 0.5 },
        { keep: { brightnes: [0, 1] }, lock: 'cutoff', waves: 5 },
        7,
      ],
    });
    const paths = errors.map((e) => e.path);
    for (const path of [
      'nmae',
      'target',
      'seed',
      'key',
      'sounds[0].params.cutof',
      'sounds[1].style',
      'sounds[1].count',
      'sounds[2].source[1]',
      'sounds[2].chord',
      'sounds[3].params.cutoff',
      'sounds[3].motion',
      'sounds[4].count',
      'sounds[5].formula',
      'sounds[5].source',
      'sounds[6].formula',
      'sounds[7].hits',
      'sounds[8].motion',
      'sounds[9].keep.brightnes',
      'sounds[9].lock',
      'sounds[9].waves',
      'sounds[10]',
    ]) {
      expect(paths).toContain(path);
    }
    const message = (path: string) => errors.find((e) => e.path === path)?.message;
    expect(message('nmae')).toBe('Unknown setting. Did you mean "name"?');
    expect(message('sounds[0].params.cutof')).toBe('Unknown setting. Did you mean "cutoff"?');
    expect(message('sounds[1].style')).toBe('Unknown style. Did you mean "stab"?');
  });

  it('defaults the amount of own waves by how many sounds they make', () => {
    const result = parseSet({
      sounds: [
        { wave: 'a' },
        { formula: 'x', count: 1 },
        { formula: 'x', count: 4 },
        { formula: 'x', preset: 'Floor' },
      ],
    });
    if (!result.ok) throw new Error('invalid');
    expect(result.set.sounds.map((e) => e.amount)).toEqual(['none', 'none', 'nudge', 'mutate']);
  });

  it('never throws', () => {
    const odd = [null, 1, 'x', [], {}, { sounds: {} }, { sounds: [null] }];
    const proto = JSON.parse('{"__proto__":1,"sounds":[{"__proto__":{},"key":"__proto__"}]}');
    for (const json of [...odd, proto]) expect(parseSet(json).ok).toBe(false);
  });

  it('limits the size of a set', () => {
    const sounds = Array.from({ length: 6 }, () => ({ count: 200 }));
    expect(errorsOf({ sounds }).map((e) => e.path)).toEqual(['sounds']);
  });

  it('makes slugs', () => {
    expect(entrySlug('Dark stab')).toBe('dark-stab');
    const taken = new Set<string>();
    expect(entrySlug('Hats', taken)).toBe('hats');
    expect(entrySlug('hats', taken)).toBe('hats-2');
  });
});

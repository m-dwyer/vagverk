import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { CYCLE_POINTS, encodeCycles } from '../src/dsp/cycles.ts';
import { createRng } from '../src/dsp/rng.ts';
import { randomise } from '../src/model/randomise.ts';
import type { Recipe } from '../src/model/recipe.ts';
import {
  LAYER_MODES,
  MACRO_IDS,
  makeRecipe,
  PARAM_IDS,
  PARAM_SPECS,
  SOURCE_KINDS,
} from '../src/model/recipe.ts';
import { hashShot, makeShot, randomShot, SHOT_KINDS } from '../src/model/shot.ts';
import { CHORD_IDS, LOOP_SECONDS, makeStack, NO_STACK, SWEEPS } from '../src/model/stack.ts';
import { STYLE_IDS, styleStart } from '../src/model/styles.ts';
import { hashSound, MORPHS, makeTable, NO_TABLE, PATHS, WAVE_COUNTS } from '../src/model/table.ts';
import type { SharePayload } from '../src/state/share.ts';
import { decodeShare, encodeShare, shareUrl } from '../src/state/share.ts';

type Rng = () => number;

function pick<T>(list: readonly T[], rng: Rng): T {
  return list[Math.floor(rng() * list.length)]!;
}

function ownWave(rng: Rng): string {
  const second = rng();
  const cycle = Array.from({ length: CYCLE_POINTS }, (_, i) => {
    const t = (2 * Math.PI * i) / CYCLE_POINTS;
    return Math.sin(t) + second * Math.sin(2 * t);
  });
  return encodeCycles([cycle])!;
}

function anyRecipe(rng: Rng, own: boolean): Recipe {
  const params = PARAM_IDS.filter(() => rng() < 0.4).map((id) => {
    const { min, max } = PARAM_SPECS[id];
    return [id, min + (max - min) * rng()];
  });
  const recipe = makeRecipe({
    seed: Math.floor(rng() * 2 ** 32),
    midi: 12 + Math.floor(rng() * 73),
    source: own && rng() < 0.5 ? 'own' : pick(SOURCE_KINDS, rng),
    params: Object.fromEntries(params),
    macros: Object.fromEntries(MACRO_IDS.filter(() => rng() < 0.4).map((id) => [id, rng()])),
    layers: Array.from({ length: Math.floor(rng() * 4) }, () => ({
      on: rng() < 0.8,
      source: pick(SOURCE_KINDS, rng),
      mode: pick(LAYER_MODES, rng),
      level: rng(),
      colour: rng(),
      ratio: 1 + Math.floor(rng() * 16),
      multiple: 1 + Math.floor(rng() * 8),
      phase: rng(),
    })),
    pins: Array.from({ length: 32 }, () => (rng() < 0.1 ? rng() : null)),
    own: own ? ownWave(rng) : null,
  });
  // A link leaves out an own wave that nothing plays.
  const played = [recipe, ...recipe.layers].some((part) => part.source === 'own');
  return played ? recipe : { ...recipe, own: null };
}

function anySound(seed: number): SharePayload {
  const rng = createRng(seed);
  const own = rng() < 0.25;
  const moving = rng() < 0.5;
  return {
    style: pick(STYLE_IDS, rng),
    recipe: anyRecipe(rng, own),
    table: moving
      ? makeTable({
          motion: rng(),
          end: rng() < 0.5 ? anyRecipe(rng, own) : null,
          waves: pick(WAVE_COUNTS, rng),
          path: pick(PATHS, rng),
          curve: 2 * rng() - 1,
          morph: pick(MORPHS, rng),
        })
      : NO_TABLE,
    stack:
      rng() < 0.5
        ? makeStack({
            thick: rng(),
            chord: pick(CHORD_IDS, rng),
            voices: 1 + Math.floor(rng() * 9),
            detune: rng(),
            width: rng(),
            wander: rng(),
            seconds: pick(LOOP_SECONDS, rng),
            sweeps: pick(SWEEPS, rng),
          })
        : NO_STACK,
  };
}

function anyHit(seed: number): SharePayload {
  const rng = createRng(seed);
  const base = makeShot({ kind: pick(SHOT_KINDS, rng), body: rng() < 0.5 ? 'sound' : 'sine' });
  return { ...anySound(seed), shot: randomShot(base, seed, 'wild') };
}

const link = (json: string) => `1.${Buffer.from(deflateSync(strToU8(json))).toString('base64url')}`;

const plain: SharePayload = {
  style: 'acid',
  recipe: styleStart('acid', 36),
  table: NO_TABLE,
  stack: NO_STACK,
};

describe('share links', () => {
  it('round trips random sounds', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const sound = anySound(seed);
      const back = decodeShare(encodeShare(sound)!)!;
      expect(back, `seed ${seed}`).toEqual(sound);
      expect(hashSound(back)).toBe(hashSound(sound));
    }
  });

  it('round trips random hits with either body', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const hit = anyHit(seed);
      const back = decodeShare(encodeShare(hit)!)!;
      expect(back.shot, `seed ${seed}`).toEqual(hit.shot);
      expect(hashShot(back.shot!, back.recipe)).toBe(hashShot(hit.shot!, hit.recipe));
      if (hit.shot!.body === 'sound') expect(back.recipe).toEqual(hit.recipe);
    }
  });

  it('leaves out an own wave that nothing plays', () => {
    const own = ownWave(createRng(5));
    const unused = makeRecipe({ source: 'saw', layers: [{ source: 'sine' }], own });
    const sound = { ...plain, recipe: unused, table: makeTable({ motion: 1, end: unused }) };
    const back = decodeShare(encodeShare(sound)!)!;
    expect(back.recipe.own).toBeNull();
    expect(back.table.end?.own).toBeNull();
    expect(hashSound(back)).toBe(hashSound(sound));

    const layered = makeRecipe({ source: 'saw', layers: [{ source: 'own', on: false }], own });
    const kept = { ...plain, recipe: layered, table: makeTable({ motion: 1, end: layered }) };
    expect(decodeShare(encodeShare(kept)!)).toEqual(kept);
  });

  it('keeps a typical sound short', () => {
    const lengths = STYLE_IDS.flatMap((style) =>
      [1, 2, 3].map((seed) => {
        const recipe = randomise(styleStart(style, 36), {
          amount: 'wild',
          style,
          seed,
          locks: new Set(),
        });
        return encodeShare({ ...plain, style, recipe })!.length;
      }),
    ).sort((a, b) => a - b);
    expect(lengths[Math.floor(lengths.length / 2)]).toBeLessThan(400);
  });

  it('gives no link for a sound that is too big', () => {
    const rng = createRng(1);
    const cycles = Array.from({ length: 8 }, () =>
      Array.from({ length: CYCLE_POINTS }, () => rng() - 0.5),
    );
    const recipe = makeRecipe({ source: 'own', own: encodeCycles(cycles) });
    expect(encodeShare({ ...plain, recipe })).toBeNull();
    expect(shareUrl({ ...plain, recipe })).toBeNull();
  });

  it('puts the link after the base, replacing any hash', () => {
    const text = encodeShare(plain);
    expect(shareUrl(plain)).toBe(`https://m-dwyer.github.io/vagverk/#s=${text}`);
    expect(shareUrl(plain, 'http://localhost/a?b#s=old')).toBe(`http://localhost/a?b#s=${text}`);
  });

  it('rejects garbage and truncated text', () => {
    const text = encodeShare(anySound(3))!;
    const bad = [
      '',
      '1.',
      'nonsense',
      '1.!!!!',
      '1.AAAA',
      '1.A',
      `2.${text.slice(2)}`,
      text.slice(0, text.length / 2),
      text.slice(0, -8),
      `1.${'A'.repeat(7000)}`,
      link('not json'),
      link('null'),
      link('[]'),
      link('{}'),
    ];
    for (const value of bad) expect(decodeShare(value), value.slice(0, 40)).toBeNull();
  });

  it('rejects oversized and hostile input', () => {
    const bomb = link(`{"r":{}}${' '.repeat(3_000_000)}`);
    expect(bomb.length).toBeLessThan(6000);
    expect(decodeShare(bomb)).toBeNull();
    expect(decodeShare(link(`${'['.repeat(90_000)}${']'.repeat(90_000)}`))).toBeNull();
    for (const json of [
      '{"r":[]}',
      '{"r":{"seed":"1"}}',
      '{"r":{"source":"kazoo"}}',
      '{"r":{},"s":"polka"}',
      '{"r":{},"h":7}',
      '{"r":{},"h":{"kind":"bell"}}',
    ]) {
      expect(decodeShare(link(json)), json).toBeNull();
    }
  });

  it('replaces fields of the wrong type with defaults', () => {
    const json =
      '{"r":{"params":"x","macros":null,"layers":[1,{"source":"kazoo"}],"pins":{},"own":5,' +
      '"__proto__":{"midi":50}},"t":"x","k":7,"n":{"a":1}}';
    expect(decodeShare(link(json))).toEqual({
      style: 'acid',
      recipe: makeRecipe(),
      table: NO_TABLE,
      stack: NO_STACK,
    });
  });

  it('cuts and cleans names', () => {
    const named = (name: string) => decodeShare(link(JSON.stringify({ r: {}, n: name })))?.name;
    expect(named('  Dark\u0000\n\u202estab   03 ')).toBe('Dark stab 03');
    expect(named('x'.repeat(100))).toBe('x'.repeat(60));
    expect(named(`${'x'.repeat(59)}\u{1f600}`)).toBe('x'.repeat(59));
    expect(named(' \u0007 ')).toBeUndefined();
    expect(decodeShare(encodeShare({ ...plain, name: 'Dark stab 03' })!)?.name).toBe(
      'Dark stab 03',
    );
  });
});

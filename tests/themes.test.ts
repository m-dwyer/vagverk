import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, parseTheme, THEMES } from '../src/ui/theme.ts';

const css = readFileSync(new URL('../src/themes.css', import.meta.url), 'utf8');

const themes = new Map(
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((block) => {
    const id = /data-theme="(\w+)"/.exec(block[1]!)?.[1] ?? '';
    const tokens = new Map(
      [...block[2]!.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1]!, m[2]!]),
    );
    return [id, tokens] as const;
  }),
);

const TOKENS = [
  '--bg',
  '--panel',
  '--raise',
  '--text',
  '--dim',
  '--edge',
  '--accent',
  '--on-accent',
  '--track',
  '--screen',
  '--screen-text',
  '--trace',
  '--bars',
  '--pin',
  '--key-white',
  '--key-black',
];

const CONTRAST: readonly [string, readonly string[], number][] = [
  ['--text', ['--bg', '--panel', '--raise'], 7],
  ['--dim', ['--bg', '--panel', '--raise'], 4.5],
  ['--on-accent', ['--accent'], 4.5],
  ['--accent', ['--bg', '--panel', '--raise'], 3],
  ['--edge', ['--bg', '--panel'], 3],
  ['--trace', ['--screen'], 7],
  ['--screen-text', ['--screen'], 4.5],
  ['--bars', ['--screen'], 3],
  ['--key-white', ['--key-black'], 7],
  ['--text', ['--track'], 3],
];

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

describe('themes.css', () => {
  it('has a block for every theme', () => {
    expect([...themes.keys()]).toEqual(THEMES.map((theme) => theme.id));
  });

  for (const { id } of THEMES) {
    it(`${id} defines every token`, () => {
      expect([...(themes.get(id)?.keys() ?? [])]).toEqual(TOKENS);
    });

    it(`${id} has enough contrast`, () => {
      const tokens = themes.get(id)!;
      for (const [front, backs, minimum] of CONTRAST) {
        for (const back of backs) {
          const ratio = contrast(tokens.get(front)!, tokens.get(back)!);
          expect(ratio, `${front} on ${back}`).toBeGreaterThanOrEqual(minimum);
        }
      }
    });
  }
});

describe('parseTheme', () => {
  it('keeps known ids', () => {
    for (const { id } of THEMES) expect(parseTheme(id)).toBe(id);
  });

  it('falls back to the default', () => {
    for (const value of [null, undefined, '', 'neon', 3]) {
      expect(parseTheme(value)).toBe(DEFAULT_THEME);
    }
  });
});

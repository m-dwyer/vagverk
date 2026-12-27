import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COLOURS, DEFAULT_LOOK, FORMS, parseLook } from '../src/ui/look.ts';

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

// Declarations per id, merged over every block whose selector names that id.
function blocks(css: string, attribute: string) {
  const found = new Map<string, { root: boolean; values: Map<string, string> }>();
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector, body] of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const id = new RegExp(`${attribute}="(\\w+)"\\]\\s*(?:,|$)`).exec(selector!.trim())?.[1];
    if (!id) continue;
    const block = found.get(id) ?? { root: false, values: new Map<string, string>() };
    block.root ||= selector!.includes(':root');
    for (const [, name, value] of body!.matchAll(/([\w-]+)\s*:\s*([^;]+);/g)) {
      block.values.set(name!, value!.trim());
    }
    found.set(id, block);
  }
  return found;
}

const palettes = blocks(read('../src/palettes.css'), 'data-colour');
const forms = blocks(read('../src/forms.css'), 'data-style');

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
  ['--pin', ['--screen'], 3],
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

describe('palettes.css', () => {
  it('has a block for every colour', () => {
    expect([...palettes.keys()]).toEqual(COLOURS.map((colour) => colour.id));
  });

  it('applies the default colour to :root', () => {
    expect(palettes.get(DEFAULT_LOOK.colour)?.root).toBe(true);
  });

  for (const { id } of COLOURS) {
    it(`${id} defines every token`, () => {
      const values = palettes.get(id)!.values;
      expect([...values.keys()]).toEqual([...TOKENS, '--shade', 'color-scheme']);
      for (const name of TOKENS) expect(values.get(name), name).toMatch(/^#[0-9a-f]{6}$/);
    });

    it(`${id} has enough contrast`, () => {
      const values = palettes.get(id)!.values;
      for (const [front, backs, minimum] of CONTRAST) {
        for (const back of backs) {
          const ratio = contrast(values.get(front)!, values.get(back)!);
          expect(ratio, `${front} on ${back}`).toBeGreaterThanOrEqual(minimum);
        }
      }
    });
  }
});

describe('forms.css', () => {
  it('has a block for every style', () => {
    expect([...forms.keys()]).toEqual(FORMS.map((form) => form.id));
  });

  it('applies the default style to :root', () => {
    expect(forms.get(DEFAULT_LOOK.form)?.root).toBe(true);
  });

  it('defines the same tokens in every style', () => {
    const names = (id: string) => [...forms.get(id)!.values.keys()].sort();
    for (const { id } of FORMS) expect(names(id), id).toEqual(names(DEFAULT_LOOK.form));
  });
});

describe('index.html', () => {
  const html = read('../index.html');
  const list = (name: string) => {
    const source = new RegExp(`const ${name} = \\[([^\\]]*)\\]`).exec(html)?.[1] ?? '';
    return [...source.matchAll(/'(\w+)'/g)].map((match) => match[1]);
  };

  it('knows the same ids', () => {
    expect(list('colours')).toEqual(COLOURS.map((colour) => colour.id));
    expect(list('forms')).toEqual(FORMS.map((form) => form.id));
  });
});

describe('parseLook', () => {
  it('keeps known ids', () => {
    for (const { id: colour } of COLOURS) {
      for (const { id: form } of FORMS) {
        expect(parseLook(JSON.stringify({ colour, form }))).toEqual({ colour, form });
      }
    }
  });

  it('falls back to the default', () => {
    for (const json of [null, '', 'not json', 'null', '3', '{}']) {
      expect(parseLook(json)).toEqual(DEFAULT_LOOK);
    }
  });

  it('falls back per field', () => {
    expect(parseLook('{"colour":"sage","form":"neon"}')).toEqual({ colour: 'sage', form: 'soft' });
    expect(parseLook('{"colour":"neon","form":"mono"}')).toEqual({ colour: 'dusk', form: 'mono' });
  });
});

describe('src', () => {
  it('has no trace of the red theme', () => {
    const root = new URL('../src/', import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((file) =>
      /\.(css|tsx?)$/.test(file),
    );
    const found = files.filter((file) => /falu/i.test(readFileSync(new URL(file, root), 'utf8')));
    expect(found).toEqual([]);
  });
});

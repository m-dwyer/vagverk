import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MACRO_IDS, PARAM_IDS, SOURCE_KINDS } from '../src/model/recipe.ts';
import { SHOT_KINDS, SHOT_PARAMS } from '../src/model/shot.ts';
import { STYLE_IDS } from '../src/model/styles.ts';
import { FORMS } from '../src/ui/look.ts';
import { TIPS } from '../src/ui/tips.ts';

const folder = new URL('../src/ui/', import.meta.url);
const sources = readdirSync(folder)
  .filter((name) => name !== 'tips.ts')
  .map((name) => readFileSync(new URL(name, folder), 'utf8'))
  .join('\n');

// Ids that the components build from a model value.
const TEMPLATES = ['style-', 'source-', 'colour-', 'kind-', 'shot-', 'morph-', 'look-'];

describe('tips', () => {
  it('keeps every text short and plain', () => {
    for (const [id, text] of Object.entries(TIPS)) {
      expect(text.length, id).toBeLessThanOrEqual(110);
      expect(text.split(/[.?!](?:\s|$)/).filter(Boolean).length, id).toBeLessThanOrEqual(3);
      expect(text.endsWith('.'), id).toBe(true);
      expect(text, id).not.toContain('—');
    }
  });

  it('has a text for every value the model offers', () => {
    const needed = [
      ...STYLE_IDS.map((id) => `style-${id}`),
      ...SOURCE_KINDS.flatMap((kind) => [`source-${kind}`, `colour-${kind}`]),
      ...PARAM_IDS.filter((id) => id !== 'colour'),
      ...MACRO_IDS,
      ...SHOT_KINDS.map((kind) => `kind-${kind}`),
      ...SHOT_PARAMS.map((param) => `shot-${param}`),
      ...['nudge', 'mutate', 'wild'].flatMap((amount) => [amount, `${amount}-hit`]),
      ...FORMS.map((form) => `look-${form.id}`),
    ];
    expect(needed.filter((id) => !(id in TIPS))).toEqual([]);
  });

  it('uses every text', () => {
    const macros: readonly string[] = MACRO_IDS;
    const unused = Object.keys(TIPS).filter(
      (id) =>
        !sources.includes(`'${id}'`) &&
        !sources.includes(`"${id}"`) &&
        !macros.includes(id) &&
        !TEMPLATES.some((prefix) => id.startsWith(prefix) && sources.includes(`\`${prefix}\${`)),
    );
    expect(unused).toEqual([]);
  });

  it('names only known ids', () => {
    const named = [...sources.matchAll(/\b(?:data-)?tip="([^"]*)"/g)].map((match) => match[1]!);
    expect(named.filter((id) => !(id in TIPS))).toEqual([]);
  });
});

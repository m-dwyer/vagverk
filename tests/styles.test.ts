import { describe, expect, it } from 'vitest';
import { isUsable } from '../src/model/randomise.ts';
import { FACTORY_PRESETS, STYLE_IDS, STYLES, styleStart } from '../src/model/styles.ts';

describe('styles', () => {
  it('has 4 uniquely named presets per style', () => {
    expect(FACTORY_PRESETS).toHaveLength(32);
    expect(new Set(FACTORY_PRESETS.map((p) => p.name)).size).toBe(32);
    for (const style of STYLE_IDS) {
      expect(FACTORY_PRESETS.filter((p) => p.style === style)).toHaveLength(4);
    }
  });

  it('has usable presets built on the style sources', () => {
    for (const preset of FACTORY_PRESETS) {
      expect(STYLES[preset.style].sources, preset.name).toContain(preset.recipe.source);
      expect(isUsable(preset.recipe), preset.name).toBe(true);
    }
  });

  it('keeps the requested midi in styleStart', () => {
    for (const style of STYLE_IDS) expect(styleStart(style, 61).midi).toBe(61);
  });
});

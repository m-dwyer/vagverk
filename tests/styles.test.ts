import { describe, expect, it } from 'vitest';
import { isUsable } from '../src/model/randomise.ts';
import { FACTORY_PRESETS, STYLE_IDS, STYLES, styleStart } from '../src/model/styles.ts';
import { endSound, isMoving } from '../src/model/table.ts';

describe('styles', () => {
  it('has 5 uniquely named presets per style', () => {
    expect(FACTORY_PRESETS).toHaveLength(40);
    expect(new Set(FACTORY_PRESETS.map((p) => p.name)).size).toBe(40);
    for (const style of STYLE_IDS) {
      expect(FACTORY_PRESETS.filter((p) => p.style === style)).toHaveLength(5);
    }
    expect(FACTORY_PRESETS.map((p) => p.recipe.seed)).toEqual(
      Array.from({ length: 40 }, (_, i) => i + 1),
    );
  });

  it('has moving presets that are usable at both ends', () => {
    expect(FACTORY_PRESETS.slice(0, 32).some((p) => isMoving(p.table))).toBe(false);
    for (const { name, style, recipe, table } of FACTORY_PRESETS.slice(32)) {
      expect(isMoving(table), name).toBe(true);
      expect(isUsable(recipe), name).toBe(true);
      expect(isUsable(endSound(recipe, style, table)), name).toBe(true);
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

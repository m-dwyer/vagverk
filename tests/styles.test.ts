import { describe, expect, it } from 'vitest';
import { isUsable } from '../src/model/randomise.ts';
import { isStacked } from '../src/model/stack.ts';
import { FACTORY_PRESETS, STYLE_IDS, STYLES, styleStart } from '../src/model/styles.ts';
import { endSound, isMoving } from '../src/model/table.ts';

describe('styles', () => {
  it('has 6 uniquely named presets per style', () => {
    expect(FACTORY_PRESETS).toHaveLength(48);
    expect(new Set(FACTORY_PRESETS.map((p) => p.name)).size).toBe(48);
    for (const style of STYLE_IDS) {
      expect(FACTORY_PRESETS.filter((p) => p.style === style)).toHaveLength(6);
    }
    expect(FACTORY_PRESETS.map((p) => p.recipe.seed)).toEqual(
      Array.from({ length: 48 }, (_, i) => i + 1),
    );
  });

  it('keeps the stacked presets last', () => {
    expect(FACTORY_PRESETS.slice(0, 40).some((p) => isStacked(p.stack))).toBe(false);
    expect(FACTORY_PRESETS.slice(40).every((p) => isStacked(p.stack))).toBe(true);
  });

  it('has moving presets that are usable at both ends', () => {
    expect(FACTORY_PRESETS.slice(0, 32).some((p) => isMoving(p.table))).toBe(false);
    for (const { name, style, recipe, table } of FACTORY_PRESETS.slice(32, 40)) {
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

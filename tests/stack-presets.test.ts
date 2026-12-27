import { describe, expect, it } from 'vitest';
import { renderLong } from '../src/dsp/stack.ts';
import { isStacked } from '../src/model/stack.ts';
import { FACTORY_PRESETS } from '../src/model/styles.ts';

const PEAK = 10 ** (-0.3 / 20);
const stacked = FACTORY_PRESETS.filter((preset) => isStacked(preset.stack));

describe('stacked factory presets', () => {
  it('are the eight loops', () => {
    expect(stacked.map((preset) => preset.name)).toEqual([
      'Stacked Acid',
      'Wide Floor',
      'Dub Chord',
      'Long Night',
      'Glass Fifths',
      'Choir Pad',
      'Arcade Chord',
      'Hoover',
    ]);
  });

  for (const preset of stacked) {
    it(`renders ${preset.name}`, () => {
      const sound = {
        recipe: preset.recipe,
        style: preset.style,
        table: { ...preset.table, waves: 8 },
        stack: { ...preset.stack, seconds: 1 },
      } as const;
      const { left, right } = renderLong(sound, 48000, 'matched');
      for (const channel of [left, right]) {
        const highest = channel.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
        expect(highest).toBeGreaterThan(0.1);
        expect(highest).toBeLessThanOrEqual(PEAK + 1e-9);
      }
    });
  }
});

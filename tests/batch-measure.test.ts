import { describe, expect, it } from 'vitest';
import { describeMeasures, measureHit, measureWave } from '../src/batch/measure.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { FACTORY_SHOTS } from '../src/model/shot.ts';
import { makeStack } from '../src/model/stack.ts';
import { makeTable } from '../src/model/table.ts';

function wave(source: 'sine' | 'saw', midi = 36, motion = 0, thick = 0) {
  return measureWave({
    recipe: makeRecipe({ source, midi }),
    style: 'acid',
    table: makeTable({ motion }),
    stack: makeStack({ thick, detune: 0.8, width: 1 }),
  });
}

function hit(name: string) {
  return measureHit(FACTORY_SHOTS.find((s) => s.name === name)!.shot, makeRecipe());
}

describe('measures', () => {
  it('ranks a sine against a saw', () => {
    const sine = wave('sine');
    const saw = wave('saw');
    expect(sine.brightness).toBeLessThan(saw.brightness);
    expect(sine.richness).toBeLessThan(saw.richness);
    expect(describeMeasures(sine, 'wave')).toBe('dark, heavy, pure');
    expect(describeMeasures(saw, 'wave')).toContain('dense');
  });

  it('finds weight, movement and width', () => {
    expect(wave('sine', 24).weight).toBeGreaterThan(wave('saw', 60).weight);
    expect(wave('saw').movement).toBe(0);
    expect(describeMeasures(wave('saw', 36, 1), 'wave')).toContain('moving');
    expect(describeMeasures(wave('saw', 48, 0, 1), 'wave')).toContain('wide');
  });

  it('has its own words for hits', () => {
    const words = (name: string) => describeMeasures(hit(name), 'hit').split(', ');
    expect(words('Warehouse Kick')).toContain('tonal');
    expect(words('Grit Snare')).toEqual(expect.not.arrayContaining(['tonal']));
    expect(words('Wide Clap')).toContain('noisy');
    expect(words('Tin Hat')).toContain('noisy');
    expect(words('Laser Zap')).toContain('moving');
  });

  it('tells a hat from a kick', () => {
    const hat = hit('Tin Hat');
    const kick = hit('Warehouse Kick');
    expect(hat.brightness).toBeGreaterThan(kick.brightness);
    expect(kick.weight).toBeGreaterThan(hat.weight);
    expect(describeMeasures(hat, 'hit')).toContain('short');
    expect(describeMeasures(kick, 'hit')).toContain('heavy');
  });
});

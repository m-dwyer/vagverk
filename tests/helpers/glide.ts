import { describe, expect, it } from 'vitest';
import type { Tone } from '../../src/dsp/render.ts';
import { renderWaves } from '../../src/dsp/table.ts';
import { FACTORY_PRESETS } from '../../src/model/styles.ts';
import { endSound, isMoving, MORPHS, makeTable } from '../../src/model/table.ts';

// Sync and FM sweeps move high harmonics quickly; that is the sound itself. 0.7 is a dip of 1.5 dB.
const KEPT = 0.7;
const MEAN_KEPT = 0.95;

/** The harmonics at unit energy, as every wave is level-matched in the exported file. */
function unit({ spectrum: { re, im } }: Tone): number[] {
  const values = [...re, ...im];
  const norm = Math.hypot(...values);
  return values.map((v) => v / norm);
}

/** The energy left in the average of two waves, against their mean energy. */
function kept(a: number[], b: number[]): number {
  return a.reduce((sum, v, i) => sum + ((v + b[i]!) / 2) ** 2, 0);
}

export function glideChecks(part: number, parts: number): void {
  describe(`gliding between neighbouring waves, part ${part + 1}`, () => {
    FACTORY_PRESETS.filter((_, i) => i % parts === part).forEach((preset) => {
      for (const morph of MORPHS) {
        it(`${preset.name} keeps its energy with ${morph}`, () => {
          const own = isMoving(preset.table) ? preset.table : makeTable({ motion: 1 });
          const table = makeTable({ ...own, waves: 64, morph });
          const end = endSound(preset.recipe, preset.style, table);
          const waves = Array.from(renderWaves(preset.recipe, end, table), unit);
          let worst = 1;
          let at = 0;
          let total = 0;
          for (let i = 1; i < waves.length; i++) {
            const value = kept(waves[i - 1]!, waves[i]!);
            total += value;
            if (value < worst) {
              worst = value;
              at = i;
            }
          }
          const mean = total / (waves.length - 1);
          const pair = `${preset.name} ${morph}: waves ${at - 1} and ${at} keep ${worst}`;
          expect(worst, pair).toBeGreaterThanOrEqual(KEPT);
          expect(mean, `${preset.name} ${morph}: mean ${mean}, ${pair}`).toBeGreaterThanOrEqual(
            MEAN_KEPT,
          );
        });
      }
    });
  });
}

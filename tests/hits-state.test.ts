import { describe, expect, it } from 'vitest';
import { renderTone } from '../src/dsp/render.ts';
import { makeRecipe } from '../src/model/recipe.ts';
import { makeShot, SHOT_KINDS, SHOT_RANGES } from '../src/model/shot.ts';
import { NO_STACK } from '../src/model/stack.ts';
import { NO_TABLE } from '../src/model/table.ts';
import { hitName, peakPath, shotOfKind } from '../src/state/hits.ts';
import { bakedRecipe, cycleCount, firstCycle, startedOwn } from '../src/state/own.ts';
import { sameShot, writeShot } from '../src/state/sides.ts';
import type { Doc } from '../src/state/studio.ts';

const doc: Doc = {
  recipe: makeRecipe(),
  style: 'acid',
  presetName: null,
  locks: [],
  table: NO_TABLE,
  stack: NO_STACK,
  shot: makeShot({ kind: 'kick' }),
};

describe('hit edits', () => {
  it('leaves the document alone when nothing changes', () => {
    expect(writeShot(doc, {})).toBe(doc);
    expect(writeShot(doc, { decay: doc.shot.decay })).toBe(doc);
    const next = writeShot(doc, { decay: doc.shot.decay === 1 ? 0 : 1 });
    expect(sameShot(next.shot, doc.shot)).toBe(false);
  });

  it('keeps the body and fits the pitch to a new kind', () => {
    for (const kind of SHOT_KINDS) {
      const shot = shotOfKind(makeShot({ body: 'sound', midi: 84 }), kind);
      expect(shot.kind).toBe(kind);
      expect(shot.body).toBe('sound');
      expect(shot.midi).toBeGreaterThanOrEqual(SHOT_RANGES[kind].midi[0]);
      expect(shot.midi).toBeLessThanOrEqual(SHOT_RANGES[kind].midi[1]);
    }
  });

  it('names a hit after its file', () => {
    expect(hitName('G1-m31_kick-hard_hit_7F3A')).toBe('Kick hard 7F3A');
  });

  it('draws peaks inside a 64 by 32 box', () => {
    expect(peakPath([-1, 1, 0, 0])).toBe('M16.00 2.00L16.00 30.00L48.00 16.00L48.00 16.00');
  });
});

describe('own waves', () => {
  it('bakes a tone into a neutral own wave', () => {
    const recipe = makeRecipe({ source: 'pulse', midi: 40, seed: 7, params: { drive: 0.5 } });
    const baked = bakedRecipe(recipe, renderTone(recipe));
    expect(baked).toEqual(makeRecipe({ source: 'own', midi: 40, seed: 7, own: baked.own }));
    expect(cycleCount(baked)).toBe(1);
    expect(firstCycle(baked)).toHaveLength(512);
  });

  it('starts an own wave from the base and keeps the other settings', () => {
    const recipe = makeRecipe({ source: 'saw', params: { colour: 0.4, drive: 0.5 } });
    const started = startedOwn(recipe);
    expect(started.source).toBe('own');
    expect(started.params).toEqual({ ...recipe.params, colour: 0 });
    expect(cycleCount(started)).toBe(1);
    expect(startedOwn(started)).toBe(started);
    const away = makeRecipe({ source: 'sine', own: started.own });
    expect(startedOwn(away)).toEqual(makeRecipe({ source: 'own', own: started.own }));
  });

  it('has no points without an own wave', () => {
    expect(cycleCount(makeRecipe())).toBe(0);
    expect(firstCycle(makeRecipe())).toBeNull();
  });
});

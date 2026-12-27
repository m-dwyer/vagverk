import { elektronNote } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import { hashRecipe, resolveParams } from '../model/recipe.ts';

export function shapeWord(recipe: Recipe): string {
  const q = resolveParams(recipe);
  const candidates: readonly (readonly [string, number])[] = [
    ['fold', q.fold],
    ['drive', q.drive],
    ['crush', Math.max(q.bits, q.rate)],
    ['rect', q.rectify],
    ['comb', q.comb],
    ['reso', q.cutoff < 0.95 ? q.reso : 0],
    ['soft', (1 - q.cutoff) * 0.8],
    ['sub', q.sub * 0.6],
    ['odd', Math.abs(q.oddEven) * 0.7],
    ['skew', Math.abs(q.asym) * 0.7],
    ['sync', q.sync],
    ['bend', Math.abs(q.bend) * 0.7],
    ['clip', q.clip],
    ['stretch', q.stretch],
    ['formant', q.formant],
    ['layer', Math.max(0, ...recipe.layers.filter((l) => l.on).map((l) => l.level)) * 0.5],
    ['drawn', Math.min(1, recipe.pins.filter((pin) => pin !== null).length / 8) * 0.6],
  ];
  let word = 'pure';
  let best = 0;
  for (const [name, score] of candidates) {
    if (score >= 0.15 && score > best) {
      word = name;
      best = score;
    }
  }
  return word;
}

export function fileStem(recipe: Recipe): string {
  const { midi, source } = recipe;
  return `${elektronNote(midi)}-m${midi}_${source}-${shapeWord(recipe)}_sc_${hashRecipe(recipe)}`;
}

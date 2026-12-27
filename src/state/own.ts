import { CYCLE_POINTS, decodeCycles, encodeCycles } from '../dsp/cycles.ts';
import { analyse, synthesise } from '../dsp/fft.ts';
import type { Tone } from '../dsp/render.ts';
import { renderSource } from '../dsp/sources.ts';
import { midiToHz } from '../model/pitch.ts';
import type { Recipe } from '../model/recipe.ts';
import { makeRecipe, PARAM_SPECS, resolveParams } from '../model/recipe.ts';

export function firstCycle(recipe: Recipe): Float64Array | null {
  const decoded = recipe.own === null ? null : decodeCycles(recipe.own);
  // A copy, so that nobody can write into the decoder's cache.
  return decoded ? decoded.data.slice(0, CYCLE_POINTS) : null;
}

export function cycleCount(recipe: Recipe): number {
  return recipe.own === null ? 0 : (decodeCycles(recipe.own)?.count ?? 0);
}

/** Switches to the own wave; with no data yet, the bare base wave becomes it. */
export function startedOwn(recipe: Recipe): Recipe {
  const copy = { ...recipe, layers: [...recipe.layers], pins: [...recipe.pins] };
  if (recipe.own !== null) {
    return recipe.source === 'own' ? recipe : makeRecipe({ ...copy, source: 'own' });
  }
  const { colour, ratio } = resolveParams(recipe);
  const base = renderSource(recipe.source, {
    colour,
    ratio,
    hz: midiToHz(recipe.midi),
    seed: recipe.seed,
  });
  const spectrum = analyse(base, CYCLE_POINTS / 2 - 1);
  const own = encodeCycles([synthesise(spectrum, CYCLE_POINTS)]);
  if (own === null) return recipe;
  const params = { ...recipe.params, colour: PARAM_SPECS.colour.default };
  return makeRecipe({ ...copy, source: 'own', own, params });
}

/** The finished tone as an own wave, with every other setting neutral. */
export function bakedRecipe(recipe: Recipe, tone: Tone): Recipe {
  const own = encodeCycles([synthesise(tone.spectrum, CYCLE_POINTS)]);
  if (own === null) return recipe;
  return makeRecipe({ seed: recipe.seed, midi: recipe.midi, source: 'own', own });
}

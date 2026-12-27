import type { PackItem } from '../export/pack.ts';
import type { Recipe } from '../model/recipe.ts';
import { NO_STACK } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import { NO_TABLE } from '../model/table.ts';
import { kindOf } from './kind.ts';
import type { UserPreset } from './presets.ts';
import { defaultPresetName } from './presets.ts';
import type { Side } from './sides.ts';
import { adopt } from './sides.ts';
import type { Doc } from './studio.ts';

export interface VariationPick {
  readonly id: number;
  readonly recipe: Recipe;
  /** The style it was made in. */
  readonly style: StyleId;
}

/** Each variation as what is being made: the sound that auditioning or using it would give. */
export function variationPack(
  doc: Doc,
  side: Side,
  picks: readonly VariationPick[],
  createdAt: number,
): { items: PackItem[]; presets: UserPreset[] } {
  const single = kindOf(doc.table, doc.stack) === 'single';
  const made = picks.map((pick) => {
    // A single wave is the variation alone, whatever table and stack settings are lying unused.
    const sound = single
      ? { recipe: pick.recipe, style: pick.style, table: NO_TABLE, stack: NO_STACK }
      : adopt(doc, side, pick.recipe);
    const { recipe, style, table, stack } = sound;
    const item: PackItem = single ? { recipe } : { recipe, sound: { recipe, style, table, stack } };
    const preset: UserPreset = {
      id: `${createdAt.toString(36)}-${pick.id}`,
      name: defaultPresetName(pick.recipe),
      tags: [],
      favourite: false,
      createdAt,
      style,
      recipe,
      locks: [],
      table,
      stack,
      shot: null,
    };
    return { item, preset };
  });
  return { items: made.map(({ item }) => item), presets: made.map(({ preset }) => preset) };
}

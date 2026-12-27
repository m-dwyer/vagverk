import { For, useContext } from 'solid-js';
import type { MacroId } from '../model/recipe.ts';
import { MACRO_DEFAULTS, MACRO_IDS } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';

const TEXT: Record<MacroId, { name: string; low: string; high: string }> = {
  bright: { name: 'Bright', low: 'Dark', high: 'Bright' },
  dirt: { name: 'Dirt', low: 'Clean', high: 'Dirty' },
  body: { name: 'Body', low: 'Thin', high: 'Full' },
  twist: { name: 'Twist', low: 'Plain', high: 'Twisted' },
};

export function Macros() {
  const studio = useContext(StudioContext);

  return (
    <div class="macros">
      <For each={MACRO_IDS}>
        {(id) => (
          <div class="macro">
            <label for={`macro-${id}`}>{TEXT[id].name}</label>
            <input
              class="range"
              type="range"
              id={`macro-${id}`}
              name={`macro-${id}`}
              min="0"
              max="1"
              step="0.01"
              value={studio.doc().recipe.macros[id]}
              onInput={(e) => studio.previewMacro(id, e.currentTarget.valueAsNumber)}
              onChange={() => studio.endGesture()}
              onDblClick={() => {
                studio.previewMacro(id, MACRO_DEFAULTS[id]);
                studio.endGesture();
              }}
            />
            <div class="macro-ends">
              <span>{TEXT[id].low}</span>
              <span>{TEXT[id].high}</span>
            </div>
          </div>
        )}
      </For>
    </div>
  );
}

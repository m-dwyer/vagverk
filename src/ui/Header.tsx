import { createMemo, Show, useContext } from 'solid-js';
import { hashRecipe } from '../model/recipe.ts';
import { FACTORY_PRESETS } from '../model/styles.ts';
import { StudioContext } from '../state/studio.ts';

export function Header(props: { onPresets: () => void; onSave: () => void }) {
  const studio = useContext(StudioContext);

  const edited = createMemo(() => {
    const { presetName, recipe } = studio.doc();
    const matches = [...studio.presets(), ...FACTORY_PRESETS].filter((p) => p.name === presetName);
    const hash = hashRecipe(recipe);
    return matches.length > 0 && matches.every((p) => hashRecipe(p.recipe) !== hash);
  });

  return (
    <header class="header">
      <h1 class="title">Vågverk</h1>
      <Show when={studio.doc().presetName}>
        {(name) => (
          <p class="preset-name">
            {name()}
            <Show when={edited()}> edited</Show>
          </p>
        )}
      </Show>
      <div class="header-actions">
        <button
          type="button"
          class="button"
          title="Undo (⌘Z)"
          disabled={!studio.canUndo()}
          onClick={() => studio.undo()}
        >
          Undo
        </button>
        <button
          type="button"
          class="button"
          title="Redo (⇧⌘Z)"
          disabled={!studio.canRedo()}
          onClick={() => studio.redo()}
        >
          Redo
        </button>
        <button type="button" class="button" onClick={() => props.onPresets()}>
          Presets
        </button>
        <button
          type="button"
          class="button"
          title="Save preset (⌘S)"
          onClick={() => props.onSave()}
        >
          Save preset
        </button>
      </div>
    </header>
  );
}

import { createMemo, For, Show, useContext } from 'solid-js';
import { hashShot } from '../model/shot.ts';
import { FACTORY_PRESETS } from '../model/styles.ts';
import { hashSound } from '../model/table.ts';
import type { Mode } from '../state/studio.ts';
import { StudioContext } from '../state/studio.ts';
import { LookPicker } from './LookPicker.tsx';
import type { TipId } from './tips.ts';

const MODES: readonly { id: Mode; label: string; tip: TipId }[] = [
  { id: 'instant', label: 'Instant', tip: 'mode-instant' },
  { id: 'deep', label: 'Deep', tip: 'mode-deep' },
  { id: 'hits', label: 'Hits', tip: 'mode-hits' },
];

export function Header(props: {
  onPresets: () => void;
  onSave: () => void;
  help: boolean;
  onHelp: () => void;
}) {
  const studio = useContext(StudioContext);

  const edited = createMemo(() => {
    const { presetName, recipe, style, table, shot, stack } = studio.current();
    if (studio.mode() === 'hits') {
      const hits = studio
        .presets()
        .flatMap((p) =>
          p.name === presetName && p.shot ? [{ shot: p.shot, recipe: p.recipe }] : [],
        );
      const current = hashShot(shot, recipe);
      return hits.length > 0 && hits.every((p) => hashShot(p.shot, p.recipe) !== current);
    }
    const waves = [...studio.presets().filter((p) => !p.shot), ...FACTORY_PRESETS];
    const matches = waves.filter((p) => p.name === presetName);
    const hash = hashSound({ recipe, style, table, stack });
    return matches.length > 0 && matches.every((p) => hashSound(p) !== hash);
  });

  return (
    <header class="header">
      <h1 class="title" tabindex="-1">
        Vågverk
      </h1>
      <fieldset class="group mode-switch">
        <legend class="visually-hidden">Mode</legend>
        <div class="segmented">
          <For each={MODES}>
            {(mode) => (
              <label class="option" for={`mode-${mode.id}`} data-tip={mode.tip}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`mode-${mode.id}`}
                  name="mode"
                  value={mode.id}
                  checked={studio.mode() === mode.id}
                  onChange={() => studio.setMode(mode.id)}
                />
                {mode.label}
              </label>
            )}
          </For>
        </div>
      </fieldset>
      <Show when={studio.current().presetName}>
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
          class="button icon-button"
          aria-label="Undo"
          data-tip="undo"
          disabled={!studio.canUndo()}
          onClick={() => studio.undo()}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <path d="M6 3 3 6l3 3M3 6h6.5a3.5 3.5 0 0 1 0 7H7" />
          </svg>
        </button>
        <button
          type="button"
          class="button icon-button"
          aria-label="Redo"
          data-tip="redo"
          disabled={!studio.canRedo()}
          onClick={() => studio.redo()}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <path d="m10 3 3 3-3 3M13 6H6.5a3.5 3.5 0 0 0 0 7H9" />
          </svg>
        </button>
        <button
          type="button"
          class="button icon-button help-button"
          aria-label="Help"
          aria-pressed={props.help ? 'true' : 'false'}
          data-tip="help"
          onClick={() => props.onHelp()}
        >
          ?
        </button>
        <Show when={studio.mode() !== 'hits'}>
          <button
            type="button"
            class="button"
            data-tip="new-sound"
            onClick={() => studio.startNew()}
          >
            New
          </button>
        </Show>
        <button type="button" class="button" data-tip="presets" onClick={() => props.onPresets()}>
          Presets
        </button>
        <button type="button" class="button" data-tip="save-preset" onClick={() => props.onSave()}>
          Save preset
        </button>
        <LookPicker />
      </div>
    </header>
  );
}

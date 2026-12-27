import { createEffect, createMemo, createSignal, For, Show, useContext } from 'solid-js';
import { download } from '../export/download.ts';
import { isStacked } from '../model/stack.ts';
import type { StyleId } from '../model/styles.ts';
import { FACTORY_PRESETS, STYLE_IDS, STYLES } from '../model/styles.ts';
import { isMoving } from '../model/table.ts';
import { StudioContext } from '../state/studio.ts';
import { Notice } from './Notice.tsx';

function MovesMark() {
  return (
    <>
      <svg class="moves-mark" viewBox="0 0 16 10" aria-hidden="true">
        <path d="M1 5C3 0 6 0 8 5s5 5 7 0" />
      </svg>
      <span class="visually-hidden"> moves</span>
    </>
  );
}

function LoopMark() {
  return (
    <>
      <svg class="loop-mark" viewBox="0 0 16 10" aria-hidden="true">
        <path d="M1 1.5h14M1 5h14M1 8.5h14" />
      </svg>
      <span class="visually-hidden"> loop</span>
    </>
  );
}

function HitMark() {
  return (
    <>
      <svg class="hit-mark" viewBox="0 0 16 10" aria-hidden="true">
        <path d="M2 9V1l3 8 3-6 3 5 3-3" />
      </svg>
      <span class="visually-hidden"> hit</span>
    </>
  );
}

export function PresetsDialog(props: { open: boolean; onClose: () => void }) {
  const studio = useContext(StudioContext);
  const [query, setQuery] = createSignal('');
  let dialog!: HTMLDialogElement;
  let fileInput!: HTMLInputElement;

  createEffect(
    () => props.open,
    (open) => {
      if (open && !dialog.open) dialog.showModal();
      else if (!open && dialog.open) dialog.close();
    },
  );

  const matches = (name: string, style: StyleId, tags: readonly string[]) => {
    const text = query().trim().toLowerCase();
    return [name, STYLES[style].label, ...tags].some((v) => v.toLowerCase().includes(text));
  };

  const yours = createMemo(() =>
    studio
      .presets()
      .filter((p) => matches(p.name, p.style, p.tags))
      .sort((a, b) => Number(b.favourite) - Number(a.favourite) || b.createdAt - a.createdAt),
  );

  const groups = createMemo(() =>
    STYLE_IDS.map((style) => ({
      style,
      items: FACTORY_PRESETS.map((preset, index) => ({ preset, index })).filter(
        ({ preset }) => preset.style === style && matches(preset.name, style, []),
      ),
    })).filter((group) => group.items.length > 0),
  );

  return (
    <dialog
      class="dialog"
      aria-labelledby="presets-title"
      ref={(el) => {
        dialog = el;
      }}
      onClose={() => props.onClose()}
    >
      <div class="dialog-head">
        <h2 id="presets-title">Presets</h2>
        <button type="button" class="button" onClick={() => props.onClose()}>
          Close
        </button>
      </div>

      <label class="visually-hidden" for="preset-search">
        Search presets
      </label>
      <input
        class="text-input"
        type="search"
        id="preset-search"
        name="preset-search"
        placeholder="Search presets"
        value={query()}
        onInput={(e) => setQuery(e.currentTarget.value)}
      />

      <h3>Your presets</h3>
      <Show when={studio.presets().length === 0}>
        <p class="help">No saved presets yet. Save the current sound to start your collection.</p>
      </Show>
      <ul class="preset-list">
        <For each={yours()} keyed={(p) => p.id}>
          {(preset) => (
            <li class="preset-row">
              <button
                type="button"
                class="button preset-load"
                onClick={() => {
                  studio.loadUserPreset(preset().id);
                  props.onClose();
                }}
              >
                {preset().name}
                <Show
                  when={preset().shot}
                  fallback={
                    <>
                      <Show when={isMoving(preset().table)}>
                        <MovesMark />
                      </Show>
                      <Show when={isStacked(preset().stack)}>
                        <LoopMark />
                      </Show>
                    </>
                  }
                >
                  <HitMark />
                </Show>
              </button>
              <button
                type="button"
                class="button"
                aria-label={`Favourite ${preset().name}`}
                data-tip="favourite"
                aria-pressed={preset().favourite ? 'true' : 'false'}
                onClick={() => studio.toggleFavourite(preset().id)}
              >
                {preset().favourite ? '★' : '☆'}
              </button>
              <button
                type="button"
                class="button"
                aria-label={`Delete ${preset().name}`}
                onClick={() => studio.deletePreset(preset().id)}
              >
                Delete
              </button>
            </li>
          )}
        </For>
      </ul>

      <h3>Factory presets</h3>
      <For each={groups()} keyed={(group) => group.style}>
        {(group) => (
          <div>
            <h4>{STYLES[group().style].label}</h4>
            <div class="factory-row">
              <For each={group().items} keyed={(item) => item.index}>
                {(item) => (
                  <button
                    type="button"
                    class="button"
                    onClick={() => {
                      studio.loadFactoryPreset(item().index);
                      props.onClose();
                    }}
                  >
                    {item().preset.name}
                    <Show when={isMoving(item().preset.table)}>
                      <MovesMark />
                    </Show>
                    <Show when={isStacked(item().preset.stack)}>
                      <LoopMark />
                    </Show>
                  </button>
                )}
              </For>
            </div>
          </div>
        )}
      </For>

      <div class="dialog-actions">
        <label class="visually-hidden" for="preset-file">
          Preset file
        </label>
        <input
          class="visually-hidden"
          type="file"
          id="preset-file"
          name="preset-file"
          accept=".json,application/json"
          tabindex="-1"
          ref={(el) => {
            fileInput = el;
          }}
          onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            void file.text().then((text) => {
              studio.importPresets(text);
              input.value = '';
            });
          }}
        />
        <button
          type="button"
          class="button"
          data-tip="preset-import"
          onClick={() => fileInput.click()}
        >
          Import file
        </button>
        <button
          type="button"
          class="button"
          data-tip="preset-export"
          onClick={() => download(studio.exportPresets())}
        >
          Export all
        </button>
        <button
          type="button"
          class="button"
          data-tip="preset-pack"
          disabled={studio.presets().length === 0}
          onClick={() => studio.exportPresetPack()}
        >
          Export WAV pack
        </button>
      </div>

      <Notice />
    </dialog>
  );
}

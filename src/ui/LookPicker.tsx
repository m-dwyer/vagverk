import { For, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';
import { COLOURS, FORMS } from './look.ts';

export function LookPicker() {
  const studio = useContext(StudioContext);

  return (
    <>
      <button type="button" class="button" popovertarget="look-menu" data-tip="look">
        Look
      </button>
      <div id="look-menu" class="popover" popover="auto">
        <fieldset class="group">
          <legend class="legend">Colour</legend>
          <For each={COLOURS}>
            {(colour) => (
              <label class="swatch" for={`look-colour-${colour.id}`} data-colour={colour.id}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`look-colour-${colour.id}`}
                  name="look-colour"
                  value={colour.id}
                  checked={studio.look().colour === colour.id}
                  onChange={() => studio.setLook({ colour: colour.id })}
                />
                <span class="swatch-face" aria-hidden="true">
                  <svg viewBox="0 0 64 32" width="100%" height="100%" aria-hidden="true">
                    <path
                      d="M7 16C11 6 17 6 21 16S31 26 35 16"
                      fill="none"
                      stroke="var(--trace)"
                      stroke-width="2"
                      stroke-linecap="round"
                    />
                    <circle cx="54" cy="16" r="4" fill="var(--accent)" />
                  </svg>
                </span>
                <span>{colour.label}</span>
              </label>
            )}
          </For>
        </fieldset>
        <fieldset class="group">
          <legend class="legend">Style</legend>
          <div class="segmented">
            <For each={FORMS}>
              {(form) => (
                <label class="option" for={`look-style-${form.id}`} data-tip={`look-${form.id}`}>
                  <input
                    class="visually-hidden"
                    type="radio"
                    id={`look-style-${form.id}`}
                    name="look-style"
                    value={form.id}
                    checked={studio.look().form === form.id}
                    onChange={() => studio.setLook({ form: form.id })}
                  />
                  {form.label}
                </label>
              )}
            </For>
          </div>
        </fieldset>
      </div>
    </>
  );
}

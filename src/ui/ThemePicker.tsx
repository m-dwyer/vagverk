import { For, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';
import { THEMES } from './theme.ts';

export function ThemePicker() {
  const studio = useContext(StudioContext);

  return (
    <fieldset class="group theme-picker">
      <legend class="visually-hidden">Theme</legend>
      <For each={THEMES}>
        {(theme) => (
          <label class="swatch" for={`theme-${theme.id}`} title={theme.label} data-theme={theme.id}>
            <input
              class="visually-hidden"
              type="radio"
              id={`theme-${theme.id}`}
              name="theme"
              value={theme.id}
              checked={studio.theme() === theme.id}
              onChange={() => studio.setTheme(theme.id)}
            />
            <span class="visually-hidden">{theme.label}</span>
            <span class="swatch-face" aria-hidden="true" />
          </label>
        )}
      </For>
    </fieldset>
  );
}

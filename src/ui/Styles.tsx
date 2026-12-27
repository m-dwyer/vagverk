import { For, useContext } from 'solid-js';
import { STYLE_IDS, STYLES } from '../model/styles.ts';
import { StudioContext } from '../state/studio.ts';

export function Styles() {
  const studio = useContext(StudioContext);

  return (
    <fieldset class="group">
      <legend class="visually-hidden">Style</legend>
      <div class="style-row">
        <For each={STYLE_IDS}>
          {(id) => (
            <label class="option" for={`style-${id}`} data-tip={`style-${id}`}>
              <input
                class="visually-hidden"
                type="radio"
                id={`style-${id}`}
                name="style"
                value={id}
                checked={studio.current().style === id}
                onChange={() => studio.setStyle(id)}
              />
              {STYLES[id].label}
            </label>
          )}
        </For>
      </div>
    </fieldset>
  );
}

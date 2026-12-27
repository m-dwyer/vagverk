import { For, useContext } from 'solid-js';
import { FX_FITS } from '../model/fx-fit.ts';
import { StudioContext } from '../state/studio.ts';

export function FxFit() {
  const studio = useContext(StudioContext);

  return (
    <div class="field" data-tip="fit-effect">
      <label for="fx-fit">Shape it for</label>
      <select
        class="select"
        id="fx-fit"
        name="fx-fit"
        onChange={(e) => {
          const select = e.currentTarget;
          const fit = FX_FITS.find((f) => f.id === select.value);
          // Back to the placeholder, so the same effect can be chosen again.
          select.value = '';
          if (fit) studio.applyFxFit(fit.id);
        }}
      >
        <option value="">Choose an effect…</option>
        <For each={FX_FITS}>{(fit) => <option value={fit.id}>{fit.label}</option>}</For>
      </select>
    </div>
  );
}

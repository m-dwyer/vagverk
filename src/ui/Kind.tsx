import { For, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';

const KINDS = [
  {
    id: 'single',
    label: 'Single wave',
    tip: 'kind-single',
    help: 'One steady tone. Use it in Oneshot on Digitakt II or Single Player on Tonverk.',
  },
  {
    id: 'wavetable',
    label: 'Wavetable',
    tip: 'kind-wavetable',
    help: 'A tone that changes as you move through it. Best in Wavefinder or Waveswarmer on Tonverk.',
  },
  {
    id: 'loop',
    label: 'Loop',
    tip: 'kind-loop',
    help: 'A wide sound or a chord. It plays as a looped sample on both devices.',
  },
] as const;

export function Kind() {
  const studio = useContext(StudioContext);

  return (
    <div class="kind">
      {/* The legend already names the group for screen readers. */}
      <span class="kind-label" aria-hidden="true">
        What do you want to make?
      </span>
      <fieldset class="group">
        <legend class="visually-hidden">What do you want to make?</legend>
        <div class="segmented">
          <For each={KINDS}>
            {(kind) => (
              <label class="option" for={`kind-${kind.id}`} data-tip={kind.tip}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`kind-${kind.id}`}
                  name="kind"
                  value={kind.id}
                  aria-describedby="kind-help"
                  checked={studio.kind() === kind.id}
                  onChange={() => studio.setKind(kind.id)}
                />
                {kind.label}
              </label>
            )}
          </For>
        </div>
      </fieldset>
      <p class="help" id="kind-help" aria-live="off">
        {KINDS.find((kind) => kind.id === studio.kind())?.help}
      </p>
    </div>
  );
}

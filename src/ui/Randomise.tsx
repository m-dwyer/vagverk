import { For, Show, useContext } from 'solid-js';
import type { RandomAmount } from '../model/randomise.ts';
import { StudioContext } from '../state/studio.ts';

const AMOUNTS: readonly { id: RandomAmount; label: string }[] = [
  { id: 'nudge', label: 'Nudge' },
  { id: 'mutate', label: 'Mutate' },
  { id: 'wild', label: 'Wild' },
];

export function Randomise() {
  const studio = useContext(StudioContext);
  const otherLocks = () => studio.doc().locks.filter((id) => id !== 'source').length;

  return (
    <div class="randomise">
      <button
        type="button"
        class="button primary large"
        data-tip="randomise"
        onClick={() => studio.randomiseNow()}
      >
        Randomise
      </button>
      <button
        type="button"
        class="button large"
        data-tip="variations"
        onClick={() => studio.variations.make()}
      >
        Make 12 variations
      </button>
      <fieldset class="group">
        <legend class="visually-hidden">Amount</legend>
        <div class="segmented">
          <For each={AMOUNTS}>
            {(amount) => (
              <label class="option" for={`amount-${amount.id}`} data-tip={amount.id}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`amount-${amount.id}`}
                  name="amount"
                  value={amount.id}
                  checked={studio.randomAmount() === amount.id}
                  onChange={() => studio.setRandomAmount(amount.id)}
                />
                {amount.label}
              </label>
            )}
          </For>
        </div>
      </fieldset>
      <label class="check" for="lock-source" data-tip="keep-wave">
        <input
          type="checkbox"
          id="lock-source"
          name="lock-source"
          checked={studio.isLocked('source')}
          onChange={() => studio.toggleLock('source')}
        />
        Keep base wave
      </label>
      <Show when={studio.mode() === 'instant' && otherLocks() > 0}>
        <div class="lock-note">
          <span>
            {otherLocks()} {otherLocks() === 1 ? 'setting' : 'settings'} locked
          </span>
          <button
            type="button"
            class="button"
            data-tip="clear-locks"
            onClick={() => studio.clearLocks()}
          >
            Clear locks
          </button>
        </div>
      </Show>
    </div>
  );
}

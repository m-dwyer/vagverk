import { For, useContext } from 'solid-js';
import type { RandomAmount } from '../model/randomise.ts';
import { StudioContext } from '../state/studio.ts';

const AMOUNTS: readonly { id: RandomAmount; label: string }[] = [
  { id: 'nudge', label: 'Nudge' },
  { id: 'mutate', label: 'Mutate' },
  { id: 'wild', label: 'Wild' },
];

export function Randomise() {
  const studio = useContext(StudioContext);

  return (
    <div class="randomise">
      <button
        type="button"
        class="button primary large"
        title="Randomise (R)"
        onClick={() => studio.randomiseNow()}
      >
        Randomise
      </button>
      <fieldset class="group">
        <legend class="visually-hidden">Amount</legend>
        <div class="segmented">
          <For each={AMOUNTS}>
            {(amount) => (
              <label class="option" for={`amount-${amount.id}`}>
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
      <label class="check" for="lock-source">
        <input
          type="checkbox"
          id="lock-source"
          name="lock-source"
          checked={studio.lockSource()}
          onChange={(e) => studio.setLockSource(e.currentTarget.checked)}
        />
        Keep base wave
      </label>
    </div>
  );
}

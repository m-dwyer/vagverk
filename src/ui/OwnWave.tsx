import { createSignal, For } from 'solid-js';
import { DrawPad } from './DrawPad.tsx';
import { FormulaField } from './FormulaField.tsx';
import { ImportAudio } from './ImportAudio.tsx';
import type { TipId } from './tips.ts';

type Tab = 'draw' | 'formula' | 'import';

const TABS: readonly { id: Tab; label: string; tip: TipId }[] = [
  { id: 'draw', label: 'Draw', tip: 'own-draw' },
  { id: 'formula', label: 'Formula', tip: 'own-formula' },
  { id: 'import', label: 'Import', tip: 'own-import' },
];

export function OwnWave() {
  const [tab, setTab] = createSignal<Tab>('draw');

  return (
    <div class="panel">
      <fieldset class="group">
        <legend class="visually-hidden">Make your own wave</legend>
        <div class="segmented">
          <For each={TABS}>
            {(item) => (
              <label class="option" for={`own-tab-${item.id}`} data-tip={item.tip}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`own-tab-${item.id}`}
                  name="own-tab"
                  checked={tab() === item.id}
                  onChange={() => setTab(item.id)}
                />
                {item.label}
              </label>
            )}
          </For>
        </div>
      </fieldset>
      {/* Hidden rather than removed, so that typed text and a loaded file stay. */}
      <div hidden={tab() !== 'draw'}>
        <DrawPad />
      </div>
      <div hidden={tab() !== 'formula'}>
        <FormulaField />
      </div>
      <div hidden={tab() !== 'import'}>
        <ImportAudio />
      </div>
    </div>
  );
}

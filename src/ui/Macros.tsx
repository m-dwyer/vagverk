import { For, Show, useContext } from 'solid-js';
import type { MacroId } from '../model/recipe.ts';
import { MACRO_DEFAULTS, MACRO_IDS } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';
import { Range } from './Range.tsx';

const ORIGINS: Record<MacroId, number> = { bright: 0.5, dirt: 0, body: 0.5, twist: 0.5 };

const TEXT: Record<MacroId, { name: string; low: string; high: string }> = {
  bright: { name: 'Bright', low: 'Dark', high: 'Bright' },
  dirt: { name: 'Dirt', low: 'Clean', high: 'Dirty' },
  body: { name: 'Body', low: 'Thin', high: 'Full' },
  twist: { name: 'Twist', low: 'Plain', high: 'Twisted' },
};

export function Macros() {
  const studio = useContext(StudioContext);

  return (
    <div class="macros">
      <For each={MACRO_IDS}>
        {(id) => (
          <div class="macro" data-tip={id}>
            <label for={`macro-${id}`}>{TEXT[id].name}</label>
            <Range
              id={`macro-${id}`}
              name={`macro-${id}`}
              min={0}
              max={1}
              step={0.01}
              value={studio.active().macros[id]}
              origin={ORIGINS[id]}
              onInput={(v) => studio.previewMacro(id, v)}
              onChange={() => studio.endGesture()}
              onDblClick={() => {
                studio.previewMacro(id, MACRO_DEFAULTS[id]);
                studio.endGesture();
              }}
            />
            <div class="macro-ends">
              <span>{TEXT[id].low}</span>
              <span>{TEXT[id].high}</span>
            </div>
          </div>
        )}
      </For>
      <Show when={studio.kind() !== 'single'}>
        <div class="macro" data-tip="motion">
          <label for="macro-motion">Motion</label>
          {/* A wavetable's Motion stops short of 0, so that a drag cannot change the kind. */}
          <Range
            id="macro-motion"
            name="macro-motion"
            min={studio.kind() === 'wavetable' ? 0.01 : 0}
            max={1}
            step={0.01}
            value={studio.current().table.motion}
            origin={0}
            onInput={(v) => studio.previewMotion(v)}
            onChange={() => studio.endGesture()}
            onDblClick={() => {
              studio.previewMotion(studio.kind() === 'wavetable' ? 0.5 : 0);
              studio.endGesture();
            }}
          />
          <div class="macro-ends">
            <span>Still</span>
            <span>Moving</span>
          </div>
        </div>
      </Show>
      <Show when={studio.kind() === 'loop'}>
        <div class="macro" data-tip="thick">
          <label for="macro-thick">Thick</label>
          <Range
            id="macro-thick"
            name="macro-thick"
            min={studio.current().stack.chord === 'none' ? 0.01 : 0}
            max={1}
            step={0.01}
            value={studio.current().stack.thick}
            origin={0}
            onInput={(v) => studio.previewThick(v)}
            onChange={() => studio.endGesture()}
            onDblClick={() => {
              studio.previewThick(0.4);
              studio.endGesture();
            }}
          />
          <div class="macro-ends">
            <span>Single</span>
            <span>Stacked</span>
          </div>
        </div>
      </Show>
    </div>
  );
}

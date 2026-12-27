import { createMemo, For, Show, useContext } from 'solid-js';
import { renderSource, WORK } from '../dsp/sources.ts';
import type { SourceKind } from '../model/recipe.ts';
import { STANDARD_SOURCES } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';
import { SOURCE_LABELS } from './labels.ts';
import { OwnWave } from './OwnWave.tsx';

const ICON_COLOURS: Record<SourceKind, number> = {
  sine: 0,
  triangle: 0,
  saw: 0,
  pulse: 0,
  organ: 0.35,
  fm: 0.25,
  sync: 0.3,
  resonant: 0.4,
  vowel: 0,
  metal: 0.4,
  noise: 0.6,
  chip: 0.6,
  own: 0,
};

const ICON_POINTS = 48;

function iconPath(kind: SourceKind): string {
  const wave = renderSource(kind, { colour: ICON_COLOURS[kind], ratio: 3, hz: 65.4, seed: 5 });
  let path = '';
  for (let i = 0; i <= ICON_POINTS; i++) {
    const value = wave[Math.floor((i * WORK) / ICON_POINTS) % WORK]!;
    path += `${i === 0 ? 'M' : 'L'}${i} ${(12 - value * 10).toFixed(2)}`;
  }
  return path;
}

const ICONS = Object.fromEntries(STANDARD_SOURCES.map((kind) => [kind, iconPath(kind)])) as Record<
  SourceKind,
  string
>;

function ownPath(points: Float64Array | null): string {
  let path = '';
  for (let i = 0; i <= ICON_POINTS; i++) {
    const at = points ? Math.floor((i * points.length) / ICON_POINTS) % points.length : 0;
    const value = points?.[at] ?? 0;
    path += `${i === 0 ? 'M' : 'L'}${i} ${(12 - value * 10).toFixed(2)}`;
  }
  return path;
}

export function Sources() {
  const studio = useContext(StudioContext);
  // Stays true once your own wave has been chosen.
  const opened = createMemo<boolean>(
    (before) => before === true || studio.active().source === 'own',
  );

  return (
    <div class="panel">
      <fieldset class="group">
        <legend class="legend">Base wave</legend>
        <div class="source-grid">
          <For each={STANDARD_SOURCES}>
            {(kind) => (
              <label class="option source" for={`source-${kind}`} data-tip={`source-${kind}`}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`source-${kind}`}
                  name="source"
                  value={kind}
                  checked={studio.active().source === kind}
                  onChange={() => studio.setSource(kind)}
                />
                <svg class="source-icon" viewBox="0 0 48 24" aria-hidden="true">
                  <path d={ICONS[kind]} />
                </svg>
                <span>{SOURCE_LABELS[kind]}</span>
              </label>
            )}
          </For>
          <label class="option source own-source" for="source-own" data-tip="source-own">
            <input
              class="visually-hidden"
              type="radio"
              id="source-own"
              name="source"
              value="own"
              checked={studio.active().source === 'own'}
              onChange={() => studio.startOwn()}
            />
            <svg class="source-icon" viewBox="0 0 48 24" aria-hidden="true">
              <path d={ownPath(studio.ownPoints())} />
            </svg>
            <span>Your own wave</span>
          </label>
        </div>
      </fieldset>
      {/* Hidden rather than removed, so that typed text and a loaded file stay. */}
      <Show when={opened()}>
        <div hidden={studio.active().source !== 'own'}>
          <OwnWave />
        </div>
      </Show>
    </div>
  );
}

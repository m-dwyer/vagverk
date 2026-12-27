import { For, useContext } from 'solid-js';
import { renderSource, WORK } from '../dsp/sources.ts';
import type { SourceKind } from '../model/recipe.ts';
import { SOURCE_KINDS } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';

const LABELS: Record<SourceKind, string> = {
  sine: 'Sine',
  triangle: 'Triangle',
  saw: 'Saw',
  pulse: 'Square / pulse',
  organ: 'Organ',
  fm: 'FM',
  sync: 'Sync',
  resonant: 'Resonant',
  vowel: 'Vowel',
  metal: 'Metal',
  noise: 'Noise',
  chip: 'Chip',
};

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

const ICONS = Object.fromEntries(SOURCE_KINDS.map((kind) => [kind, iconPath(kind)])) as Record<
  SourceKind,
  string
>;

export function Sources() {
  const studio = useContext(StudioContext);

  return (
    <fieldset class="group">
      <legend class="legend">Base wave</legend>
      <div class="source-grid">
        <For each={SOURCE_KINDS}>
          {(kind) => (
            <label class="option source" for={`source-${kind}`}>
              <input
                class="visually-hidden"
                type="radio"
                id={`source-${kind}`}
                name="source"
                value={kind}
                checked={studio.doc().recipe.source === kind}
                onChange={() => studio.setSource(kind)}
              />
              <svg class="source-icon" viewBox="0 0 48 24" aria-hidden="true">
                <path d={ICONS[kind]} />
              </svg>
              <span>{LABELS[kind]}</span>
            </label>
          )}
        </For>
      </div>
    </fieldset>
  );
}

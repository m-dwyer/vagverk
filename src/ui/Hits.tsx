import { For, useContext } from 'solid-js';
import type { RandomAmount } from '../model/randomise.ts';
import { FACTORY_SHOTS, SHOT_KINDS, SHOT_PARAMS } from '../model/shot.ts';
import { StudioContext } from '../state/studio.ts';
import { ExportPanel } from './ExportPanel.tsx';
import { HitDisplay, KIND_LABELS } from './HitDisplay.tsx';
import { Kit } from './Kit.tsx';
import { Pitch } from './Pitch.tsx';
import { PreviewFx } from './PreviewFx.tsx';
import { Range } from './Range.tsx';
import type { TipId } from './tips.ts';

const PARAM_NAMES: Record<(typeof SHOT_PARAMS)[number], string> = {
  sweep: 'Sweep',
  snap: 'Snap',
  decay: 'Decay',
  tone: 'Tone',
  noise: 'Noise',
  drive: 'Drive',
  crush: 'Crush',
};

const BODIES = [
  { id: 'sine', label: 'Sine', tip: 'body-sine' satisfies TipId },
  { id: 'sound', label: 'Your sound', tip: 'body-sound' satisfies TipId },
] as const;

const AMOUNTS: readonly { id: RandomAmount; label: string; tip: TipId }[] = [
  { id: 'nudge', label: 'Nudge', tip: 'nudge-hit' },
  { id: 'mutate', label: 'Mutate', tip: 'mutate-hit' },
  { id: 'wild', label: 'Wild', tip: 'wild-hit' },
];

export function Hits() {
  const studio = useContext(StudioContext);

  return (
    <>
      <HitDisplay />
      <fieldset class="group">
        <legend class="visually-hidden">Kind</legend>
        <div class="style-row">
          <For each={SHOT_KINDS}>
            {(kind) => (
              <label class="option" for={`shot-${kind}`} data-tip={`kind-${kind}`}>
                <input
                  class="visually-hidden"
                  type="radio"
                  id={`shot-${kind}`}
                  name="shot-kind"
                  value={kind}
                  checked={studio.shot().kind === kind}
                  onChange={() => studio.setShotKind(kind)}
                />
                {KIND_LABELS[kind]}
              </label>
            )}
          </For>
        </div>
      </fieldset>
      <div class="columns">
        <div class="column">
          <div class="hit-params">
            <For each={SHOT_PARAMS}>
              {(param) => {
                // `shot-noise` is the noise kind.
                const id = param === 'noise' ? 'shot-noise-mix' : `shot-${param}`;
                return (
                  <div class="param" data-tip={`shot-${param}`}>
                    <label for={id}>{PARAM_NAMES[param]}</label>
                    <span class="param-value">{Math.round(studio.shot()[param] * 100)}%</span>
                    <Range
                      class="param-range"
                      id={id}
                      min={0}
                      max={1}
                      step={0.01}
                      value={studio.shot()[param]}
                      onInput={(v) => studio.previewShot({ [param]: v })}
                      onChange={() => studio.endGesture()}
                    />
                  </div>
                );
              }}
            </For>
            <fieldset class="group hit-body">
              <legend class="legend">Body</legend>
              <div class="segmented">
                <For each={BODIES}>
                  {(body) => (
                    <label class="option" for={`shot-body-${body.id}`} data-tip={body.tip}>
                      <input
                        class="visually-hidden"
                        type="radio"
                        id={`shot-body-${body.id}`}
                        name="shot-body"
                        value={body.id}
                        checked={studio.shot().body === body.id}
                        onChange={() => studio.setShot({ body: body.id })}
                      />
                      {body.label}
                    </label>
                  )}
                </For>
              </div>
            </fieldset>
          </div>

          <div class="randomise">
            <button
              type="button"
              class="button primary large"
              data-tip="randomise"
              onClick={() => studio.randomiseShot()}
            >
              Randomise
            </button>
            <fieldset class="group">
              <legend class="visually-hidden">Amount</legend>
              <div class="segmented">
                <For each={AMOUNTS}>
                  {(amount) => (
                    <label class="option" for={`amount-${amount.id}`} data-tip={amount.tip}>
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
            <button
              type="button"
              class="button large"
              data-tip="make-kit"
              onClick={() => studio.kit.make('kit')}
            >
              Make a kit
            </button>
            <button
              type="button"
              class="button large"
              data-tip="more-hits"
              onClick={() => studio.kit.make('more')}
            >
              Make 12 more like this
            </button>
          </div>

          <Kit />

          <section class="section">
            <h2 class="section-title">Factory hits</h2>
            <div class="factory-row">
              <For each={FACTORY_SHOTS}>
                {(factory, index) => (
                  <button
                    type="button"
                    class="button"
                    onClick={() => studio.loadFactoryShot(index())}
                  >
                    {factory.name}
                  </button>
                )}
              </For>
            </div>
          </section>

          <PreviewFx />
        </div>
        <div class="column">
          <div class="panel-out">
            <Pitch />
            <ExportPanel />
          </div>
        </div>
      </div>
    </>
  );
}

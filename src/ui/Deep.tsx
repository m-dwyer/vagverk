import { For, Show, useContext } from 'solid-js';
import type { ParamId } from '../model/recipe.ts';
import { StudioContext } from '../state/studio.ts';
import { HarmonicEditor } from './HarmonicEditor.tsx';
import { LayerList } from './LayerList.tsx';
import { Movement } from './Movement.tsx';
import { LockButton, ParamSlider } from './ParamSlider.tsx';
import { StackSection } from './StackSection.tsx';

const SHAPE: readonly ParamId[] = ['sync', 'bend', 'asym', 'drive', 'fold', 'clip', 'rectify'];
const TONE: readonly ParamId[] = [
  'tilt',
  'oddEven',
  'cutoff',
  'reso',
  'formant',
  'formantFreq',
  'comb',
  'combSpacing',
  'stretch',
  'scatter',
  'sub',
];
const LOFI: readonly ParamId[] = ['bits', 'rate'];

function Params(props: { title: string; ids: readonly ParamId[]; class: string }) {
  return (
    <section class="section">
      <h2 class="section-title" id={`section-${props.title.toLowerCase()}`} tabindex="-1">
        {props.title}
      </h2>
      <div class={props.class}>
        <For each={props.ids}>{(id) => <ParamSlider id={id} />}</For>
      </div>
    </section>
  );
}

export function Deep() {
  const studio = useContext(StudioContext);

  return (
    <Show when={studio.mode() === 'deep'}>
      <div class="deep">
        <Show when={studio.moving()}>
          <Movement />
        </Show>
        <Show when={studio.kind() === 'loop'}>
          <StackSection />
        </Show>
        <section class="section">
          <div class="section-head">
            <h2 class="section-title" id="section-layers" tabindex="-1">
              Layers
            </h2>
            <LockButton
              label="Lock layers"
              locked={studio.isLocked('layers')}
              onToggle={() => studio.toggleLock('layers')}
            />
          </div>
          <LayerList />
        </section>
        <div class="deep-grid">
          <Params title="Shape" ids={SHAPE} class="params" />
          <Params title="Tone" ids={TONE} class="param-columns" />
          <Params title="Lo-fi" ids={LOFI} class="params" />
        </div>
        <section class="section">
          <div class="section-head">
            <h2 class="section-title" id="section-harmonics" tabindex="-1">
              Harmonics
            </h2>
            <LockButton
              label="Lock harmonics"
              locked={studio.isLocked('pins')}
              onToggle={() => studio.toggleLock('pins')}
            />
          </div>
          <HarmonicEditor />
        </section>
      </div>
    </Show>
  );
}

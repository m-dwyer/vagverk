import { createEffect, createSignal, For, Show, useContext } from 'solid-js';
import { shapeWord } from '../export/naming.ts';
import { StudioContext } from '../state/studio.ts';
import { SOURCE_LABELS } from './labels.ts';
import { revealHeading } from './scroll.ts';

const EXPORT_AS = { single: 'a pack', wavetable: 'wavetables', loop: 'loops' } as const;

export function Variations() {
  const studio = useContext(StudioContext);
  const items = () => studio.variations.items();
  const kept = () => items().filter((item) => item.picked).length;

  let section: HTMLElement | undefined;
  let list: HTMLUListElement | undefined;
  // Held while the next batch is made, so that the page does not shrink and move.
  const [height, setHeight] = createSignal(0);
  // The batches already there when this mounts are not new.
  let shown: number | undefined;
  createEffect(
    () => ({ made: studio.variations.made(), busy: studio.variations.busy() }),
    ({ made, busy }) => {
      if (shown === undefined) shown = made;
      if (busy) return;
      // The whole batch, so that the page is long enough to scroll to it.
      const fresh = made !== shown;
      shown = made;
      const frame = requestAnimationFrame(() => {
        setHeight(list?.offsetHeight ?? 0);
        if (fresh && section?.isConnected) revealHeading(section);
      });
      return () => cancelAnimationFrame(frame);
    },
  );

  return (
    <Show when={items().length > 0 || studio.variations.busy()}>
      <section
        class="section variations"
        ref={(el) => {
          section = el;
        }}
      >
        <h2 class="section-title" tabindex="-1">
          Variations
        </h2>
        <div class="variation-actions">
          <button
            type="button"
            class="button"
            data-tip="more-variations"
            onClick={() => studio.variations.make()}
          >
            {kept() > 0 ? 'Replace the rest' : 'Make 12 more'}
          </button>
          <button
            type="button"
            class="button"
            data-tip="export-all"
            disabled={items().length === 0}
            onClick={() => studio.variations.exportPicked()}
          >
            {kept() > 0 ? `Export ${kept()} kept` : `Export all ${items().length}`}
          </button>
          <Show when={studio.kind() === 'single'}>
            <button
              type="button"
              class="button"
              data-tip="export-chain"
              disabled={items().length === 0}
              onClick={() => studio.variations.exportChain()}
            >
              Export as one chain
            </button>
          </Show>
          <button type="button" class="button" onClick={() => studio.variations.close()}>
            Close
          </button>
        </div>
        <p class="help">
          Click a wave to hear it. Keep the ones you like, then export them as{' '}
          {EXPORT_AS[studio.kind()]}.
        </p>
        <ul
          class="tiles"
          style={{ 'min-height': studio.variations.busy() ? `${height()}px` : '0px' }}
          ref={(el) => {
            list = el;
          }}
        >
          <For each={items()} keyed={false}>
            {(item, i) => (
              <li class="tile">
                <button
                  type="button"
                  class={['tile-play', { 'tile-on': studio.variations.auditionId() === item().id }]}
                  aria-label={`Play variation ${i + 1}, ${SOURCE_LABELS[item().recipe.source]}, ${shapeWord(item().recipe)}`}
                  aria-pressed={studio.variations.auditionId() === item().id ? 'true' : 'false'}
                  onClick={() => studio.variations.audition(item().id)}
                >
                  <svg
                    class="tile-wave"
                    viewBox="0 0 64 32"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path d={item().path} />
                  </svg>
                  <span class="tile-code">{item().stem.slice(-4)}</span>
                </button>
                <div class="tile-actions">
                  <label class="check" for={`variation-${i}-keep`} data-tip="keep">
                    <input
                      type="checkbox"
                      id={`variation-${i}-keep`}
                      name={`variation-${i}-keep`}
                      aria-label={`Keep variation ${i + 1}`}
                      checked={item().picked}
                      onChange={() => studio.variations.togglePick(item().id)}
                    />
                    Keep
                  </label>
                  <button
                    type="button"
                    class="button tile-use"
                    data-tip="use"
                    aria-label={`Use variation ${i + 1}`}
                    onClick={() => studio.variations.use(item().id)}
                  >
                    Use
                  </button>
                </div>
              </li>
            )}
          </For>
        </ul>
      </section>
    </Show>
  );
}

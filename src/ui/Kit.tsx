import { createEffect, createSignal, For, Show, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';
import { KIND_LABELS } from './HitDisplay.tsx';
import { revealHeading } from './scroll.ts';

// The word after the kind in the file name, as in `C2-m24_kick-hard_hit_7F3A`.
function hitWord(stem: string): string {
  return stem.split('_')[1]?.split('-')[1] ?? '';
}

export function Kit() {
  const studio = useContext(StudioContext);
  const items = () => studio.kit.items();
  const kept = () => items().filter((item) => item.picked).length;

  let section: HTMLElement | undefined;
  let list: HTMLUListElement | undefined;
  // Held while the next kit is made, so that the page does not shrink and move.
  const [height, setHeight] = createSignal(0);
  // The kits already there when this mounts are not new.
  let shown: number | undefined;
  createEffect(
    () => ({ made: studio.kit.made(), busy: studio.kit.busy() }),
    ({ made, busy }) => {
      if (shown === undefined) shown = made;
      if (busy) return;
      // The whole kit, so that the page is long enough to scroll to it.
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
    <Show when={items().length > 0 || studio.kit.busy()}>
      <section
        class="section kit"
        ref={(el) => {
          section = el;
        }}
      >
        <h2 class="section-title" tabindex="-1">
          Kit
        </h2>
        <div class="variation-actions">
          <button
            type="button"
            class="button"
            data-tip="export-all"
            disabled={items().length === 0}
            onClick={() => studio.kit.exportPicked()}
          >
            {kept() > 0 ? `Export ${kept()} kept` : `Export all ${items().length}`}
          </button>
          <button
            type="button"
            class="button"
            data-tip="export-chain"
            disabled={items().length === 0}
            onClick={() => studio.kit.exportChain()}
          >
            Export as one chain
          </button>
          <button type="button" class="button" onClick={() => studio.kit.close()}>
            Close
          </button>
        </div>
        <p class="help">
          Click a hit to hear it. Keep the ones you like, then export them as a pack.
        </p>
        <ul
          class="tiles"
          style={{ 'min-height': studio.kit.busy() ? `${height()}px` : '0px' }}
          ref={(el) => {
            list = el;
          }}
        >
          <For each={items()} keyed={false}>
            {(item, i) => (
              <li class="tile">
                <button
                  type="button"
                  class={['tile-play', { 'tile-on': studio.kit.playingId() === item().id }]}
                  aria-label={`Play hit ${i + 1}, ${item().shot.kind}, ${hitWord(item().stem)}`}
                  aria-pressed={studio.kit.playingId() === item().id ? 'true' : 'false'}
                  onClick={() => studio.kit.play(item().id)}
                >
                  <svg
                    class="tile-wave"
                    viewBox="0 0 64 32"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path d={item().path} />
                  </svg>
                  <span class="tile-code">
                    {KIND_LABELS[item().shot.kind]} {item().stem.slice(-4)}
                  </span>
                </button>
                <div class="tile-actions">
                  <label class="check" for={`kit-${i}-keep`} data-tip="keep">
                    <input
                      type="checkbox"
                      id={`kit-${i}-keep`}
                      name={`kit-${i}-keep`}
                      aria-label={`Keep hit ${i + 1}`}
                      checked={item().picked}
                      onChange={() => studio.kit.togglePick(item().id)}
                    />
                    Keep
                  </label>
                  <button
                    type="button"
                    class="button tile-use"
                    data-tip="use"
                    aria-label={`Use hit ${i + 1}`}
                    onClick={() => studio.kit.use(item().id)}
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

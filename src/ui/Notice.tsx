import { Show, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';

export function Notice() {
  const studio = useContext(StudioContext);

  return (
    <div class="notice" role="status">
      <Show when={studio.notice()}>
        {(notice) => (
          <div class="notice-body">
            <span>{notice().text}</span>
            <Show when={studio.canRestore()}>
              <button type="button" class="button" onClick={() => studio.restoreDeleted()}>
                Undo
              </button>
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}

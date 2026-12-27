import { Show, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';

export function Notice() {
  const studio = useContext(StudioContext);

  return (
    <div class="notice" role="status">
      <Show when={studio.notice()}>
        {(notice) => (
          <div class="notice-body">
            <Show when={notice().error} fallback={<span>{notice().text}</span>}>
              <span role="alert">{notice().text}</span>
            </Show>
            <Show when={studio.canRestore()}>
              <button type="button" class="button" onClick={() => studio.restoreDeleted()}>
                Undo
              </button>
            </Show>
            <Show when={notice().error}>
              <button type="button" class="button" onClick={() => studio.dismissNotice()}>
                Dismiss
              </button>
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}

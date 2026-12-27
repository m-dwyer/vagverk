import { createEffect, useContext } from 'solid-js';
import { parseTags } from '../state/presets.ts';
import { StudioContext } from '../state/studio.ts';

export function SaveDialog(props: { open: boolean; onClose: () => void }) {
  const studio = useContext(StudioContext);
  let dialog!: HTMLDialogElement;
  let nameInput!: HTMLInputElement;
  let tagsInput!: HTMLInputElement;

  createEffect(
    () => ({ open: props.open, name: studio.suggestedName() }),
    ({ open, name }) => {
      if (open && !dialog.open) {
        nameInput.value = name;
        tagsInput.value = '';
        dialog.showModal();
        nameInput.select();
      } else if (!open && dialog.open) {
        dialog.close();
      }
    },
  );

  return (
    <dialog
      class="dialog"
      aria-labelledby="save-title"
      ref={(el) => {
        dialog = el;
      }}
      onClose={() => props.onClose()}
    >
      <form
        class="save-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nameInput.value.trim()) return;
          studio.savePreset(nameInput.value, parseTags(tagsInput.value));
          props.onClose();
        }}
      >
        <h2 id="save-title">Save preset</h2>
        <div class="field" data-tip="save-name">
          <label for="save-name">Name</label>
          <input
            class="text-input"
            type="text"
            id="save-name"
            name="save-name"
            maxlength="60"
            required
            autocomplete="off"
            ref={(el) => {
              nameInput = el;
            }}
          />
        </div>
        <div class="field" data-tip="tags">
          <label for="save-tags">Tags, separated by commas</label>
          <input
            class="text-input"
            type="text"
            id="save-tags"
            name="save-tags"
            autocomplete="off"
            ref={(el) => {
              tagsInput = el;
            }}
          />
        </div>
        <div class="dialog-actions">
          <button type="submit" class="button primary">
            Save preset
          </button>
          <button type="button" class="button" onClick={() => props.onClose()}>
            Cancel
          </button>
        </div>
      </form>
    </dialog>
  );
}

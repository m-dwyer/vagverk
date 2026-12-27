import type { Studio } from '../state/studio.ts';

export const NOTE_KEYS = 'awsedftgyhujk';
const TEXT_TYPES = ['text', 'search', 'number', 'email', 'password', 'url', 'tel'];
const SPACE_TYPES = ['checkbox', 'radio', 'file', 'button', 'submit'];

function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return TEXT_TYPES.includes(target.type);
  if (target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

function usesSpace(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return SPACE_TYPES.includes(target.type);
  return target instanceof HTMLButtonElement;
}

export function installShortcuts(studio: Studio, openSave: () => void): () => void {
  let held: string | null = null;

  function releaseHeld() {
    if (held === null) return;
    held = null;
    studio.stop();
  }

  function onKeyDown(e: KeyboardEvent) {
    const key = e.key.toLowerCase();

    if (e.metaKey || e.ctrlKey) {
      let action: (() => void) | undefined;
      if (key === 'z') action = e.shiftKey ? studio.redo : studio.undo;
      else if (key === 'y' && e.ctrlKey) action = studio.redo;
      else if (key === 's') action = openSave;
      if (!action) return;
      const dialogOpen = document.querySelector('dialog[open]') !== null;
      if (key !== 's' && (dialogOpen || isTextEntry(e.target))) return;
      e.preventDefault();
      if (!e.repeat && !dialogOpen) action();
      return;
    }

    if (e.altKey || e.defaultPrevented) return;
    if (document.querySelector('dialog[open]') || isTextEntry(e.target)) return;
    if (e.target instanceof HTMLSelectElement) return;

    const hits = studio.mode() === 'hits';

    if (key === ' ') {
      if (usesSpace(e.target)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (hits) studio.playShot();
      else if (studio.sounding() === null) studio.play(studio.current().recipe.midi);
      else studio.stop();
    } else if (e.repeat) {
      return;
    } else if (key === 'r') {
      if (hits) studio.randomiseShot();
      else studio.randomiseNow();
    } else if (key === 'v') {
      if (hits) studio.kit.make('more');
      else studio.variations.make();
    } else if (key === 'b' && hits) {
      studio.kit.make('kit');
    } else if (key === 'm') {
      studio.setMode(studio.mode() === 'instant' ? 'deep' : 'instant');
    } else {
      const offset = key.length === 1 ? NOTE_KEYS.indexOf(key) : -1;
      if (offset < 0) return;
      const { midi } = hits ? studio.shot() : studio.current().recipe;
      held = key;
      studio.play(midi - (midi % 12) + offset);
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key.toLowerCase() === held) releaseHeld();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseHeld);
  return () => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', releaseHeld);
  };
}

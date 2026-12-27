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
  if (target instanceof HTMLElement && target.tagName === 'SUMMARY') return true;
  return target instanceof HTMLButtonElement;
}

export function installShortcuts(studio: Studio, openSave: () => void): () => void {
  let held: string | null = null;
  // Whether focus last moved by pointer. Space then plays, whatever was clicked.
  let byPointer = false;
  let swallowSpace = false;

  function releaseHeld() {
    if (held === null) return;
    held = null;
    studio.stop();
  }

  function onPointerDown() {
    byPointer = true;
  }

  // In the capture phase, so that the focused control never sees a Space that plays.
  function onKeyDownFirst(e: KeyboardEvent) {
    if (e.key === 'Tab' || e.key.startsWith('Arrow')) byPointer = false;
    if (e.key !== ' ' || !byPointer) return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (document.querySelector('dialog[open]') || isTextEntry(e.target)) return;
    e.preventDefault();
    swallowSpace = true;
    if (!e.repeat) studio.togglePlay();
  }

  // Firefox clicks a button on keyup.
  function onKeyUpFirst(e: KeyboardEvent) {
    if (e.key !== ' ' || !swallowSpace) return;
    swallowSpace = false;
    e.preventDefault();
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
      if (!e.repeat) studio.togglePlay();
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
      studio.strike(midi - (midi % 12) + offset);
    }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key.toLowerCase() === held) releaseHeld();
  }

  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('keydown', onKeyDownFirst, true);
  window.addEventListener('keyup', onKeyUpFirst, true);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseHeld);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('keydown', onKeyDownFirst, true);
    window.removeEventListener('keyup', onKeyUpFirst, true);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', releaseHeld);
  };
}

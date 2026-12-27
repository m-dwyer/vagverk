import { onSettled } from 'solid-js';
import type { TipId } from './tips.ts';
import { TIPS } from './tips.ts';

const DELAY_MS = 500;
const WARM_MS = 300;
const CLICK_MS = 400;
const HOLD_PX = 10;
const GAP = 8;
const EDGE = 8;
const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]';
// Holding these plays, drags or draws. Text fields keep their own menu for pasting.
const NO_HOLD =
  'input[type="range"], input[type="text"], input[type="search"], .draw-pad, .harmonics-display, .display-canvas, .hit-screen, .keyboard';
const QUIET_KEYS = ['Shift', 'Control', 'Alt', 'Meta'];

type Source = 'hover' | 'focus' | 'hold';

interface Hold {
  pointerId: number;
  x: number;
  y: number;
  fired: boolean;
}

function textOf(anchor: Element): string | undefined {
  return TIPS[anchor.getAttribute('data-tip') as TipId];
}

function tipOf(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest('[data-tip]') : null;
}

export function Tips() {
  let box!: HTMLDivElement;

  onSettled(() => {
    let shown: Element | null = null;
    let waiting: Element | null = null;
    let source: Source | null = null;
    let hovered: Element | null = null;
    // Stays without a tip until the pointer leaves it.
    let dismissed: Element | null = null;
    let described: Element | null = null;
    let hiddenAt = -Infinity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hold: Hold | null = null;
    let swallow = false;
    let swallowTimer: ReturnType<typeof setTimeout> | undefined;

    const observer = new MutationObserver(() => {
      if (!shown) return;
      if (!shown.isConnected || shown.getClientRects().length === 0) stop();
      else if (box.textContent !== textOf(shown)) {
        box.textContent = textOf(shown) ?? '';
        place(shown);
      }
    });

    function place(anchor: Element) {
      box.style.left = '0px';
      box.style.top = '0px';
      const at = anchor.getBoundingClientRect();
      const { width, height } = box.getBoundingClientRect();
      const { clientWidth, clientHeight } = document.documentElement;
      const centred = at.left + at.width / 2 - width / 2;
      const above = at.top - GAP - height;
      const top = above >= EDGE ? above : at.bottom + GAP;
      box.style.left = `${Math.max(EDGE, Math.min(centred, clientWidth - width - EDGE))}px`;
      box.style.top = `${Math.max(EDGE, Math.min(top, clientHeight - height - EDGE))}px`;
    }

    function describe(anchor: Element) {
      const active = document.activeElement;
      const element =
        active && anchor.contains(active)
          ? active
          : anchor.matches(FOCUSABLE)
            ? anchor
            : anchor.querySelector(FOCUSABLE);
      if (!element) return;
      const ids = element.getAttribute('aria-describedby')?.split(' ') ?? [];
      element.setAttribute('aria-describedby', [...ids, box.id].join(' '));
      described = element;
    }

    function undescribe() {
      if (!described) return;
      const ids = (described.getAttribute('aria-describedby')?.split(' ') ?? []).filter(
        (id) => id !== box.id,
      );
      if (ids.length > 0) described.setAttribute('aria-describedby', ids.join(' '));
      else described.removeAttribute('aria-describedby');
      described = null;
    }

    function show(anchor: Element) {
      waiting = null;
      const text = textOf(anchor);
      if (!text || !anchor.isConnected || anchor.getClientRects().length === 0) return;
      shown = anchor;
      box.textContent = text;
      box.showPopover();
      place(anchor);
      describe(anchor);
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['hidden', 'open', 'data-tip'],
      });
    }

    function stop() {
      clearTimeout(timer);
      waiting = null;
      source = null;
      if (!shown) return;
      observer.disconnect();
      box.hidePopover();
      undescribe();
      shown = null;
      hiddenAt = performance.now();
    }

    function schedule(anchor: Element, from: Source) {
      stop();
      source = from;
      if (from === 'hover' && performance.now() - hiddenAt < WARM_MS) {
        show(anchor);
        return;
      }
      waiting = anchor;
      timer = setTimeout(() => {
        if (hold) hold.fired = true;
        show(anchor);
      }, DELAY_MS);
    }

    function dismiss() {
      dismissed = shown ?? waiting ?? dismissed;
      stop();
    }

    function release() {
      clearTimeout(swallowTimer);
      swallow = false;
    }

    function onPointerOver(e: PointerEvent) {
      if (e.pointerType === 'touch' || !(e.target instanceof Element)) return;
      if (dismissed && !dismissed.contains(e.target)) dismissed = null;
      const anchor = tipOf(e.target);
      if (anchor === hovered) return;
      hovered = anchor;
      if (source === 'hover') stop();
      if (anchor && anchor !== dismissed && e.buttons === 0) schedule(anchor, 'hover');
    }

    function onPointerOut(e: PointerEvent) {
      // No related target means the pointer left the window.
      if (e.pointerType === 'touch' || e.relatedTarget !== null) return;
      hovered = null;
      dismissed = null;
      if (source === 'hover') stop();
    }

    function onPointerDown(e: PointerEvent) {
      release();
      stop();
      hold = null;
      const anchor = tipOf(e.target);
      dismissed = anchor;
      if (e.pointerType !== 'touch' || !e.isPrimary || !anchor) return;
      if ((e.target as Element).closest(NO_HOLD)) return;
      hold = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, fired: false };
      schedule(anchor, 'hold');
    }

    function onPointerMove(e: PointerEvent) {
      if (!hold || hold.fired || hold.pointerId !== e.pointerId) return;
      if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) <= HOLD_PX) return;
      hold = null;
      stop();
    }

    function onPointerEnd(e: PointerEvent) {
      if (!hold || hold.pointerId !== e.pointerId) return;
      if (hold.fired) {
        swallow = true;
        swallowTimer = setTimeout(release, CLICK_MS);
      } else stop();
      hold = null;
    }

    function onClick(e: MouseEvent) {
      if (!swallow) return;
      release();
      e.preventDefault();
      e.stopPropagation();
    }

    function onContextMenu(e: Event) {
      if (hold || swallow) e.preventDefault();
    }

    function onScroll() {
      // Focusing an element can scroll it into view before its tip is due.
      if (source === 'focus' && !shown) return;
      hold = null;
      dismiss();
    }

    function onKeyDown(e: KeyboardEvent) {
      if (QUIET_KEYS.includes(e.key)) return;
      release();
      if (e.key === 'Tab') dismissed = null;
      else dismiss();
    }

    function onFocusIn(e: FocusEvent) {
      if (!(e.target instanceof Element) || !e.target.matches(':focus-visible')) return;
      const anchor = tipOf(e.target);
      if (anchor && anchor !== dismissed && anchor !== shown) schedule(anchor, 'focus');
    }

    function onFocusOut() {
      if (source === 'focus') stop();
    }

    const listening = new AbortController();
    const options = { capture: true, passive: true, signal: listening.signal };
    const active = { capture: true, signal: listening.signal };
    document.addEventListener('pointerover', onPointerOver, options);
    document.addEventListener('pointerout', onPointerOut, options);
    document.addEventListener('pointerdown', onPointerDown, options);
    document.addEventListener('pointermove', onPointerMove, options);
    document.addEventListener('pointerup', onPointerEnd, options);
    document.addEventListener('pointercancel', onPointerEnd, options);
    document.addEventListener('wheel', onScroll, options);
    document.addEventListener('scroll', onScroll, options);
    document.addEventListener('keydown', onKeyDown, options);
    document.addEventListener('focusin', onFocusIn, options);
    document.addEventListener('focusout', onFocusOut, options);
    // On the window, so that a held click is stopped before any handler on the document.
    window.addEventListener('click', onClick, active);
    window.addEventListener('contextmenu', onContextMenu, active);

    return () => {
      listening.abort();
      stop();
      release();
    };
  });

  return (
    <div
      id="tip"
      class="tip"
      role="tooltip"
      popover="manual"
      ref={(el) => {
        box = el;
      }}
    />
  );
}

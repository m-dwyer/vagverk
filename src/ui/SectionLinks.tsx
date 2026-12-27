import { createEffect, createMemo, createSignal, For, onSettled, useContext } from 'solid-js';
import { StudioContext } from '../state/studio.ts';
import { scrollBehaviour, scrollUnderSticky, stickyHeight } from './scroll.ts';

function headingId(name: string): string {
  return `section-${name.toLowerCase()}`;
}

function sectionOf(name: string): Element | null {
  if (name === 'Main') return document.querySelector('.columns > .column');
  if (name === 'Export') return document.getElementById('export-panel');
  return document.getElementById(headingId(name))?.closest('section') ?? null;
}

/** The row of links to the parts of the Deep page, inside the sticky display. */
export function SectionLinks() {
  const studio = useContext(StudioContext);
  const names = createMemo(() => [
    'Main',
    ...(studio.moving() ? ['Movement'] : []),
    ...(studio.kind() === 'loop' ? ['Stack'] : []),
    'Layers',
    'Shape',
    'Tone',
    'Lo-fi',
    'Harmonics',
    'Export',
  ]);
  const [current, setCurrent] = createSignal('Main');
  // The last link pressed stays marked while its section shows, as some sit side by side.
  let picked: string | null = null;
  const seen = new Set<string>();
  let row: HTMLElement | undefined;

  // Only the row scrolls, never the page, and at once so as not to cut short a scroll of the page.
  createEffect(
    () => current(),
    () => {
      const link = row?.querySelector('[aria-current="true"]');
      if (!row || !link) return;
      const box = link.getBoundingClientRect();
      const frame = row.getBoundingClientRect();
      if (box.left >= frame.left && box.right <= frame.right) return;
      row.scrollBy({ left: box.left - frame.left - (frame.width - box.width) / 2 });
    },
  );

  function mark() {
    const next =
      picked !== null && seen.has(picked) ? picked : names().find((name) => seen.has(name));
    if (next) setCurrent(next);
  }

  function go(name: string) {
    picked = name;
    setCurrent(name);
    if (name === 'Main') {
      window.scrollTo({ top: 0, behavior: scrollBehaviour() });
      document.querySelector<HTMLElement>('.title')?.focus({ preventScroll: true });
      return;
    }
    const section = sectionOf(name);
    if (!section) return;
    scrollUnderSticky(section);
    const heading = document.getElementById(name === 'Export' ? 'export-panel' : headingId(name));
    heading?.focus({ preventScroll: true });
  }

  createEffect(
    () => names().join(),
    (list) => {
      let observer: IntersectionObserver | undefined;
      const frame = requestAnimationFrame(() => {
        const elements = new Map<Element, string>();
        for (const name of list.split(',')) {
          const element = sectionOf(name);
          if (element) elements.set(element, name);
        }
        seen.clear();
        observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              const name = elements.get(entry.target)!;
              if (entry.isIntersecting) seen.add(name);
              else seen.delete(name);
            }
            mark();
          },
          // Without what the sticky block and the transport cover.
          { rootMargin: `-${stickyHeight() + 16}px 0px -80px 0px` },
        );
        for (const element of elements.keys()) observer.observe(element);
      });
      return () => {
        cancelAnimationFrame(frame);
        observer?.disconnect();
      };
    },
  );

  onSettled(() => {
    const root = document.documentElement;
    const display = document.querySelector<HTMLElement>('.display');
    const resize = new ResizeObserver(() => {
      if (display) root.style.setProperty('--sticky-h', `${display.offsetHeight}px`);
    });
    if (display) resize.observe(display);

    // Scrolling by hand hands the mark back to what is in view.
    const byHand = () => {
      picked = null;
      mark();
    };
    window.addEventListener('wheel', byHand, { passive: true });
    window.addEventListener('touchmove', byHand, { passive: true });
    return () => {
      resize.disconnect();
      root.style.removeProperty('--sticky-h');
      window.removeEventListener('wheel', byHand);
      window.removeEventListener('touchmove', byHand);
    };
  });

  return (
    <nav
      class="section-links"
      aria-label="Sections"
      ref={(el) => {
        row = el;
      }}
    >
      <For each={names()}>
        {(name) => (
          <button
            type="button"
            aria-current={current() === name ? 'true' : undefined}
            onClick={() => go(name)}
          >
            {name}
          </button>
        )}
      </For>
    </nav>
  );
}

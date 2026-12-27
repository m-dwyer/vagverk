const GAP = 8;

export function scrollBehaviour(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
}

/** How much of the top of the window the sticky parts cover. */
export function stickyHeight(): number {
  const display = document.querySelector<HTMLElement>('.app-deep .display');
  const stuck = display && getComputedStyle(display).position === 'sticky';
  const help = document.querySelector<HTMLElement>('.help-line-on');
  return Math.max(stuck ? display.offsetHeight : 0, help?.offsetHeight ?? 0);
}

function transportTop(): number {
  return document.querySelector('.transport')?.getBoundingClientRect().top ?? window.innerHeight;
}

export function scrollUnderSticky(element: Element): void {
  const top = element.getBoundingClientRect().top + window.scrollY - stickyHeight() - GAP;
  window.scrollTo({ top, behavior: scrollBehaviour() });
}

function inView(element: Element): boolean {
  const box = element.getBoundingClientRect();
  return box.top >= stickyHeight() && box.bottom <= transportTop();
}

/** Brings a new section into view and focuses its heading, unless it can be seen already. */
export function revealHeading(section: Element): void {
  const heading = section.querySelector('h2');
  if (!heading) return;
  if (inView(heading)) {
    const tile = section.querySelector('.tile');
    // A section already at the top can show no more, even when its tile does not fit.
    const atTop = section.getBoundingClientRect().top <= stickyHeight() + GAP + 1;
    if (!tile || inView(tile) || atTop) return;
  }
  section.scrollIntoView({ block: 'start', behavior: scrollBehaviour() });
  heading.focus({ preventScroll: true });
}

/** Scrolls just far enough to show an element above the transport. */
export function revealAbove(element: Element): void {
  const box = element.getBoundingClientRect();
  const over = box.bottom - (transportTop() - GAP);
  if (over <= 0) return;
  const top = Math.min(over, box.top - stickyHeight() - GAP);
  window.scrollBy({ top, behavior: scrollBehaviour() });
}

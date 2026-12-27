import type { ScopeColours } from '../viz/scope.ts';

export const THEMES = [
  { id: 'hardware', label: 'Hardware' },
  { id: 'night', label: 'Night studio' },
  { id: 'daylight', label: 'Daylight' },
  { id: 'falu', label: 'Falu red' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];
export const THEME_KEY = 'vagverk.theme.v1';
export const DEFAULT_THEME: ThemeId = 'hardware';

export function parseTheme(value: unknown): ThemeId {
  return THEMES.find((theme) => theme.id === value)?.id ?? DEFAULT_THEME;
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', token('--bg'));
}

export function readScopeColours(): ScopeColours {
  return { trace: token('--trace'), bars: token('--bars'), playhead: token('--screen-text') };
}

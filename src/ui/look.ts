import type { ScopeColours } from '../viz/scope.ts';

export const COLOURS = [
  { id: 'dusk', label: 'Dusk' },
  { id: 'sage', label: 'Sage' },
  { id: 'mist', label: 'Mist' },
  { id: 'steel', label: 'Steel' },
  { id: 'amber', label: 'Amber' },
  { id: 'daylight', label: 'Daylight' },
] as const;
export const FORMS = [
  { id: 'soft', label: 'Soft' },
  { id: 'faceplate', label: 'Faceplate' },
  { id: 'mono', label: 'Mono' },
] as const;
export type ColourId = (typeof COLOURS)[number]['id'];
export type FormId = (typeof FORMS)[number]['id'];
export interface Look {
  readonly colour: ColourId;
  readonly form: FormId;
}
export const DEFAULT_LOOK: Look = { colour: 'dusk', form: 'soft' };
export const LOOK_KEY = 'vagverk.look.v1';

export function parseLook(json: string | null): Look {
  let saved: { colour?: unknown; form?: unknown } = {};
  try {
    saved = JSON.parse(json ?? '{}') ?? {};
  } catch {
    // corrupt value: use the default look
  }
  return {
    colour: COLOURS.find((c) => c.id === saved.colour)?.id ?? DEFAULT_LOOK.colour,
    form: FORMS.find((f) => f.id === saved.form)?.id ?? DEFAULT_LOOK.form,
  };
}

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function applyLook(look: Look): void {
  document.documentElement.dataset.colour = look.colour;
  document.documentElement.dataset.style = look.form;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', token('--bg'));
}

export function readScopeColours(): ScopeColours {
  return {
    trace: token('--trace'),
    bars: token('--bars'),
    playhead: token('--screen-text'),
    grid: token('--screen-text'),
    screen: token('--screen'),
    pin: token('--pin'),
  };
}

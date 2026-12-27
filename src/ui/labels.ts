import type { ParamId, SourceKind } from '../model/recipe.ts';
import { PARAM_SPECS } from '../model/recipe.ts';

export const SOURCE_LABELS: Record<SourceKind, string> = {
  sine: 'Sine',
  triangle: 'Triangle',
  saw: 'Saw',
  pulse: 'Square / pulse',
  organ: 'Organ',
  fm: 'FM',
  sync: 'Sync',
  resonant: 'Resonant',
  vowel: 'Vowel',
  metal: 'Metal',
  noise: 'Noise',
  chip: 'Chip',
};

export const PARAM_LABELS: Record<ParamId, string> = {
  colour: 'Colour',
  ratio: 'Ratio',
  asym: 'Skew',
  drive: 'Drive',
  fold: 'Fold',
  rectify: 'Rectify',
  tilt: 'Tilt',
  oddEven: 'Odd / even',
  comb: 'Comb',
  combSpacing: 'Comb spacing',
  cutoff: 'Low-pass',
  reso: 'Resonance',
  scatter: 'Phase scatter',
  sub: 'Sub',
  bits: 'Bit crush',
  rate: 'Rate crush',
  bend: 'Bend',
  sync: 'Sync',
  clip: 'Clip',
  stretch: 'Stretch',
  formant: 'Formant',
  formantFreq: 'Formant pitch',
};

export function usesRatio(kind: SourceKind): boolean {
  return kind === 'fm' || kind === 'metal';
}

function formatHz(hz: number): string {
  return hz >= 999.5 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
}

/** `hz` is the pitch of the note, which the low-pass frequency follows. */
export function formatParam(id: ParamId, value: number, hz: number): string {
  if (id === 'ratio') return `${value}×`;
  if (id === 'combSpacing') return `every ${value}`;
  if (id === 'cutoff') return value >= 1 ? 'Off' : formatHz(2 ** (10 * value) * hz);
  if (id === 'formantFreq') return formatHz(200 * 2 ** (4.3 * value));
  const percent = Math.round(value * 100);
  if (PARAM_SPECS[id].min >= 0) return `${percent}%`;
  return percent > 0 ? `+${percent}` : `${percent}`;
}

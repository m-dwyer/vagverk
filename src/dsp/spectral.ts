import type { Params, Pins } from '../model/recipe.ts';
import type { Spectrum } from './fft.ts';
import { createRng, mixSeed } from './rng.ts';

const REFERENCE_HARMONICS = 48;

/** Moves harmonic k up to round(k^(1 + 0.35·stretch)). */
export function stretchSpectrum(s: Spectrum, stretch: number): Spectrum {
  if (stretch === 0) return s;
  const re = new Float64Array(s.re.length);
  const im = new Float64Array(s.im.length);
  for (let k = 1; k < s.re.length; k++) {
    const to = Math.round(k ** (1 + 0.35 * stretch));
    if (to >= re.length) continue;
    re[to] = re[to]! + s.re[k]!;
    im[to] = im[to]! + s.im[k]!;
  }
  return { re, im };
}

function formantGain(f: number, q: Params): number {
  const f1 = 200 * 2 ** (4.3 * q.formantFreq);
  const bump = (centre: number) => Math.exp(-(Math.log2(f / centre) ** 2) / 0.08);
  return 1 + q.formant * 8 * (bump(f1) + 0.5 * bump(2.6 * f1));
}

export function shapeSpectrum(s: Spectrum, q: Params, seed: number, hz: number): void {
  const rng = createRng(mixSeed(seed, 3));
  const fc = 2 ** (10 * q.cutoff);
  for (let k = 1; k < s.re.length; k++) {
    let gain = k ** (1.2 * q.tilt);
    if (q.oddEven > 0 && k % 2 === 0) gain *= 1 - q.oddEven;
    if (q.oddEven < 0 && k % 2 === 1 && k > 1) gain *= 1 + q.oddEven;
    gain *= 1 - q.comb * (0.5 - 0.5 * Math.cos((2 * Math.PI * (k - 1)) / q.combSpacing));
    if (q.cutoff < 0.999) {
      gain *= 1 / Math.sqrt(1 + (k / fc) ** 8);
      gain *= 1 + 6 * q.reso * Math.exp(-(Math.log2(k / fc) ** 2) / 0.06);
    }
    if (q.formant > 0) gain *= formantGain(k * hz, q);
    let re = s.re[k]! * gain;
    let im = s.im[k]! * gain;
    if (q.scatter > 0 && k >= 2) {
      const angle = q.scatter * Math.PI * (2 * rng() - 1);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      [re, im] = [re * cos - im * sin, re * sin + im * cos];
    }
    s.re[k] = re;
    s.im[k] = im;
  }
}

export function addSub(s: Spectrum, sub: number, anchor: Spectrum = s): void {
  const magnitude = Math.hypot(s.re[1]!, s.im[1]!);
  const re = anchor.re[1]!;
  const im = anchor.im[1]!;
  const length = Math.hypot(re, im);
  if (length < 1e-6) {
    s.re[1] = 0;
    s.im[1] = -(magnitude < 1e-6 ? sub : magnitude + sub);
  } else {
    const gain = (magnitude + sub) / length;
    s.re[1] = re * gain;
    s.im[1] = im * gain;
  }
}

/** The largest low harmonic: the size a pin of 1 stands for. */
export function referenceOf(s: Spectrum): number {
  let max = 0;
  for (let k = 1; k <= REFERENCE_HARMONICS && k < s.re.length; k++) {
    max = Math.max(max, Math.hypot(s.re[k]!, s.im[k]!));
  }
  return max < 1e-9 ? 1 : max;
}

export function applyPins(s: Spectrum, pins: Pins, reference: number, anchor: Spectrum = s): void {
  pins.forEach((pin, i) => {
    if (pin === null) return;
    const k = i + 1;
    const target = pin * reference;
    const re = anchor.re[k]!;
    const im = anchor.im[k]!;
    const magnitude = Math.hypot(re, im);
    if (magnitude < 1e-9) {
      s.re[k] = 0;
      s.im[k] = -target;
    } else {
      s.re[k] = re * (target / magnitude);
      s.im[k] = im * (target / magnitude);
    }
  });
}

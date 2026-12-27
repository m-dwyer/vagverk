interface Tables {
  cos: Float64Array;
  sin: Float64Array;
}

const CACHE_LIMIT = 16;
const twiddleCache = new Map<number, Tables>();
const synthCache = new Map<number, Tables>();

function cachedTables(cache: Map<number, Tables>, size: number, entries: number): Tables {
  const hit = cache.get(size);
  if (hit) return hit;
  const cos = new Float64Array(entries);
  const sin = new Float64Array(entries);
  for (let i = 0; i < entries; i++) {
    const angle = (2 * Math.PI * i) / size;
    cos[i] = Math.cos(angle);
    sin[i] = Math.sin(angle);
  }
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  const tables = { cos, sin };
  cache.set(size, tables);
  return tables;
}

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

function transform(re: Float64Array, im: Float64Array, sign: 1 | -1): void {
  const n = re.length;
  if (!isPowerOfTwo(n)) throw new RangeError(`FFT size must be a power of two, got ${n}`);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  const { cos, sin } = cachedTables(twiddleCache, n, n >> 1);
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const stride = n / size;
    for (let start = 0; start < n; start += size) {
      for (let j = 0; j < half; j++) {
        const wr = cos[j * stride]!;
        const wi = sign * sin[j * stride]!;
        const a = start + j;
        const b = a + half;
        const tr = re[b]! * wr - im[b]! * wi;
        const ti = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - tr;
        im[b] = im[a]! - ti;
        re[a] = re[a]! + tr;
        im[a] = im[a]! + ti;
      }
    }
  }
}

export function fft(re: Float64Array, im: Float64Array): void {
  transform(re, im, -1);
}

export function ifft(re: Float64Array, im: Float64Array): void {
  transform(re, im, 1);
  const n = re.length;
  for (let i = 0; i < n; i++) {
    re[i] = re[i]! / n;
    im[i] = im[i]! / n;
  }
}

/** Index k is the harmonic number; index 0 (DC) is unused. */
export interface Spectrum {
  re: Float64Array;
  im: Float64Array;
}

export function analyse(wave: Float64Array, harmonics: number): Spectrum {
  const n = wave.length;
  const binRe = Float64Array.from(wave);
  const binIm = new Float64Array(n);
  fft(binRe, binIm);
  const re = new Float64Array(harmonics + 1);
  const im = new Float64Array(harmonics + 1);
  const scale = 2 / n;
  for (let k = 1; k <= harmonics && k < n / 2; k++) {
    re[k] = binRe[k]! * scale;
    im[k] = binIm[k]! * scale;
  }
  return { re, im };
}

export function synthesise(spectrum: Spectrum, length: number, cycles = 1): Float64Array {
  const harmonics = spectrum.re.length - 1;

  if (cycles === 1 && length >= 1024 && isPowerOfTwo(length)) {
    const binRe = new Float64Array(length);
    const binIm = new Float64Array(length);
    const scale = length / 2;
    for (let k = 1; k <= harmonics && k < length / 2; k++) {
      binRe[k] = spectrum.re[k]! * scale;
      binIm[k] = spectrum.im[k]! * scale;
      binRe[length - k] = binRe[k]!;
      binIm[length - k] = -binIm[k]!;
    }
    ifft(binRe, binIm);
    return binRe;
  }

  const out = new Float64Array(length);
  const { cos, sin } = cachedTables(synthCache, length, length);
  for (let k = 1; k <= harmonics && k * cycles < length / 2; k++) {
    const a = spectrum.re[k]!;
    const b = spectrum.im[k]!;
    if (a === 0 && b === 0) continue;
    const step = k * cycles;
    let index = 0;
    for (let n = 0; n < length; n++) {
      out[n] = out[n]! + a * cos[index]! - b * sin[index]!;
      index += step;
      if (index >= length) index -= length;
    }
  }
  return out;
}

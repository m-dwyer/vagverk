import { describe, expect, it } from 'vitest';
import { encodeWav } from '../src/export/wav.ts';

const left = Float64Array.of(0.5, -0.25, 0);
const right = Float64Array.of(-0.5, 0.75, 1);

function samples(bytes: Uint8Array, count: number): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: count }, (_, i) => view.getFloat32(44 + 4 * i, true));
}

describe('encodeWav with two channels', () => {
  const options = { sampleRate: 48000, format: 'float32' } as const;

  it('interleaves them in a stereo file', () => {
    const bytes = encodeWav([left, right], { ...options, channels: 2 });
    expect(bytes.length).toBe(44 + 6 * 4);
    expect(samples(bytes, 6)).toEqual([0.5, -0.5, -0.25, 0.75, 0, 1]);
  });

  it('averages them in a mono file', () => {
    const bytes = encodeWav([left, right], { ...options, channels: 1 });
    expect(bytes.length).toBe(44 + 3 * 4);
    expect(samples(bytes, 3)).toEqual([0, 0.25, 0.5]);
  });

  it('still doubles a single array into stereo', () => {
    const bytes = encodeWav(left, { ...options, channels: 2 });
    expect(samples(bytes, 6)).toEqual([0.5, 0.5, -0.25, -0.25, 0, 0]);
  });

  it('counts the loop end in frames', () => {
    const bytes = encodeWav([left, right], {
      ...options,
      channels: 2,
      loop: { midi: 36, cents: 0 },
    });
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(bytes.length - 60 + 48, true)).toBe(2);
  });
});

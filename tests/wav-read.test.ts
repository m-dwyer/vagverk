import { describe, expect, it } from 'vitest';
import { decodeWav } from '../src/export/wav-read.ts';

const VALUES = [0, 0.5, -0.5, -1, 0.25, -0.25];

function chunk(id: string, body: Uint8Array): number[] {
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, body.length, true);
  const pad = body.length % 2 ? [0] : [];
  return [...new TextEncoder().encode(id), ...size, ...body, ...pad];
}

function riff(...chunks: number[][]): Uint8Array {
  const body = new Uint8Array([...new TextEncoder().encode('WAVE'), ...chunks.flat()]);
  return new Uint8Array(chunk('RIFF', body));
}

function fmt(tag: number, channels: number, bits: number, extensible = false): number[] {
  const body = new Uint8Array(extensible ? 40 : 16);
  const view = new DataView(body.buffer);
  view.setUint16(0, extensible ? 0xfffe : tag, true);
  view.setUint16(2, channels, true);
  view.setUint32(4, 48000, true);
  view.setUint32(8, (48000 * channels * bits) / 8, true);
  view.setUint16(12, (channels * bits) / 8, true);
  view.setUint16(14, bits, true);
  if (extensible) {
    view.setUint16(16, 22, true);
    view.setUint16(24, tag, true);
  }
  return chunk('fmt ', body);
}

function samples(tag: number, bits: number, values: readonly number[]): Uint8Array {
  const width = bits / 8;
  const body = new Uint8Array(values.length * width);
  const view = new DataView(body.buffer);
  values.forEach((v, i) => {
    const at = i * width;
    if (tag === 3 && bits === 32) view.setFloat32(at, v, true);
    else if (tag === 3) view.setFloat64(at, v, true);
    else if (bits === 8) view.setUint8(at, 128 + v * 128);
    else if (bits === 16) view.setInt16(at, v * 32768, true);
    else if (bits === 32) view.setInt32(at, v * 2147483648, true);
    else {
      const whole = v * 8388608;
      body.set([whole & 0xff, (whole >> 8) & 0xff, (whole >> 16) & 0xff], at);
    }
  });
  return body;
}

const FORMATS = [
  [1, 8],
  [1, 16],
  [1, 24],
  [1, 32],
  [3, 32],
  [3, 64],
] as const;

describe('decodeWav', () => {
  for (const [tag, bits] of FORMATS) {
    for (const extensible of [false, true]) {
      const name = `${bits}-bit ${tag === 1 ? 'PCM' : 'float'}${extensible ? ', extensible' : ''}`;
      it(`reads ${name} in stereo`, () => {
        const data = chunk('data', samples(tag, bits, VALUES));
        const wav = decodeWav(riff(fmt(tag, 2, bits, extensible), data));
        expect(wav.sampleRate).toBe(48000);
        expect(wav.bits).toBe(bits);
        expect(wav.format).toBe(tag === 1 ? 'pcm' : 'float');
        expect([...wav.channels[0]!]).toEqual([0, -0.5, 0.25]);
        expect([...wav.channels[1]!]).toEqual([0.5, -1, -0.25]);
      });
    }
  }

  it('skips unknown chunks and their padding', () => {
    const odd = chunk('LIST', new Uint8Array(3));
    const data = chunk('data', samples(1, 8, [0, 0.5, -0.5]));
    const wav = decodeWav(riff(odd, fmt(1, 1, 8), odd, data, odd));
    expect([...wav.channels[0]!]).toEqual([0, 0.5, -0.5]);
  });

  it('reads from the middle of a larger buffer', () => {
    const file = riff(fmt(1, 1, 16), chunk('data', samples(1, 16, [0.5])));
    const wider = new Uint8Array(file.length + 3);
    wider.set(file, 3);
    expect([...decodeWav(wider.subarray(3)).channels[0]!]).toEqual([0.5]);
  });

  it('says plainly what is wrong', () => {
    const data = chunk('data', samples(1, 16, [0.5, 0.5]));
    const good = riff(fmt(1, 1, 16), data);
    expect(() => decodeWav(new Uint8Array(4))).toThrow('This is not a WAV file.');
    expect(() => decodeWav(good.subarray(0, good.length - 2))).toThrow('cut short');
    expect(() => decodeWav(riff(data))).toThrow('no fmt chunk');
    expect(() => decodeWav(riff(fmt(1, 1, 16)))).toThrow('no data chunk');
    expect(() => decodeWav(riff(fmt(2, 1, 16), data))).toThrow('Compressed');
    expect(() => decodeWav(riff(fmt(1, 1, 12), data))).toThrow('12-bit PCM');
    expect(() => decodeWav(riff(fmt(1, 0, 16), data))).toThrow('channel count');
    expect(() => decodeWav(riff(fmt(1, 1, 16), chunk('data', new Uint8Array())))).toThrow(
      'no audio',
    );
  });
});

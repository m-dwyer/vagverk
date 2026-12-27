export type SampleFormat = 'pcm16' | 'pcm24' | 'float32';

export interface WavLoop {
  midi: number;
  cents: number;
  start?: number;
  end?: number;
}

export interface WavOptions {
  sampleRate: number;
  format: SampleFormat;
  channels: 1 | 2;
  loop?: WavLoop;
}

const BYTES_PER_SAMPLE: Record<SampleFormat, number> = { pcm16: 2, pcm24: 3, float32: 4 };
const SMPL_SIZE = 60;

/** A pair is left and right; one channel averages them. */
export function encodeWav(
  input: Float64Array | readonly [Float64Array, Float64Array],
  options: WavOptions,
): Uint8Array<ArrayBuffer> {
  const { sampleRate, format, channels, loop } = options;
  const [left, right] = input instanceof Float64Array ? [input, input] : input;
  const frames = left.length;
  const width = BYTES_PER_SAMPLE[format];
  const blockAlign = width * channels;
  const dataSize = frames * blockAlign;
  const pad = dataSize % 2;
  const size = 44 + dataSize + pad + (loop ? 8 + SMPL_SIZE : 0);
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);

  const tag = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  const u16 = (offset: number, value: number) => view.setUint16(offset, value, true);
  const u32 = (offset: number, value: number) => view.setUint32(offset, value, true);

  tag(0, 'RIFF');
  u32(4, size - 8);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  u32(16, 16);
  u16(20, format === 'float32' ? 3 : 1);
  u16(22, channels);
  u32(24, sampleRate);
  u32(28, sampleRate * blockAlign);
  u16(32, blockAlign);
  u16(34, width * 8);
  tag(36, 'data');
  u32(40, dataSize);

  let offset = 44;
  for (let n = 0; n < frames; n++) {
    for (let c = 0; c < channels; c++) {
      const x = channels === 1 ? (left[n]! + right[n]!) / 2 : (c === 0 ? left : right)[n]!;
      const clamped = Math.max(-1, Math.min(1, x));
      if (format === 'float32') {
        view.setFloat32(offset, x, true);
      } else if (format === 'pcm16') {
        view.setInt16(offset, Math.round(clamped * 32767), true);
      } else {
        const v = Math.round(clamped * 8388607);
        view.setUint8(offset, v & 0xff);
        view.setUint8(offset + 1, (v >> 8) & 0xff);
        view.setUint8(offset + 2, (v >> 16) & 0xff);
      }
      offset += width;
    }
  }
  offset += pad;

  if (loop) {
    const fraction = Math.round((Math.max(0, loop.cents) / 100) * 2 ** 32);
    tag(offset, 'smpl');
    u32(offset + 4, SMPL_SIZE);
    const body = offset + 8;
    // Fields left at zero: manufacturer, product, SMPTE, sampler data, loop id/type/fraction/count.
    u32(body + 8, Math.round(1e9 / sampleRate));
    u32(body + 12, loop.midi);
    u32(body + 16, Math.min(0xffffffff, Math.max(0, fraction)));
    u32(body + 28, 1);
    u32(body + 44, loop.start ?? 0);
    u32(body + 48, loop.end ?? frames - 1);
  }

  return bytes;
}

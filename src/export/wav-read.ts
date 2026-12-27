export interface DecodedWav {
  sampleRate: number;
  channels: Float32Array[];
  bits: number;
  format: 'pcm' | 'float';
}

const PCM = 1;
const FLOAT = 3;
const EXTENSIBLE = 0xfffe;
const MAX_CHANNELS = 32;

interface Format {
  tag: number;
  channels: number;
  sampleRate: number;
  blockAlign: number;
  bits: number;
}

function textAt(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function readFormat(view: DataView, body: number, size: number): Format {
  if (size < 16) throw new Error('The fmt chunk is too short.');
  let tag = view.getUint16(body, true);
  if (tag === EXTENSIBLE) {
    if (size < 40) throw new Error('The extensible fmt chunk is too short.');
    // The first two bytes of the sub-format GUID are the plain format tag.
    tag = view.getUint16(body + 24, true);
  }
  return {
    tag,
    channels: view.getUint16(body + 2, true),
    sampleRate: view.getUint32(body + 4, true),
    blockAlign: view.getUint16(body + 12, true),
    bits: view.getUint16(body + 14, true),
  };
}

function reader(view: DataView, format: Format): (offset: number) => number {
  const { tag, bits } = format;
  if (tag === PCM) {
    if (bits === 8) return (at) => (view.getUint8(at) - 128) / 128;
    if (bits === 16) return (at) => view.getInt16(at, true) / 32768;
    if (bits === 24) {
      return (at) => (view.getUint16(at, true) + view.getInt8(at + 2) * 65536) / 8388608;
    }
    if (bits === 32) return (at) => view.getInt32(at, true) / 2147483648;
    throw new Error(`${bits}-bit PCM is not supported. Use 8, 16, 24 or 32 bits.`);
  }
  if (tag === FLOAT) {
    if (bits === 32) return (at) => view.getFloat32(at, true);
    if (bits === 64) return (at) => view.getFloat64(at, true);
    throw new Error(`${bits}-bit float is not supported. Use 32 or 64 bits.`);
  }
  throw new Error(`Compressed WAV files (format ${tag}) are not supported. Use PCM or float.`);
}

export function decodeWav(bytes: Uint8Array): DecodedWav {
  if (bytes.length < 12 || textAt(bytes, 0) !== 'RIFF' || textAt(bytes, 8) !== 'WAVE') {
    throw new Error('This is not a WAV file.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let format: Format | null = null;
  let data: { start: number; size: number } | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = textAt(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (body + size > bytes.length) throw new Error('The file is cut short.');
    if (id === 'fmt ') format = readFormat(view, body, size);
    else if (id === 'data') data = { start: body, size };
    // Chunks of odd length are followed by a pad byte.
    offset = body + size + (size % 2);
  }
  if (view.getUint32(4, true) + 8 > bytes.length + 1) throw new Error('The file is cut short.');
  if (!format) throw new Error('The file has no fmt chunk.');
  if (!data) throw new Error('The file has no data chunk.');

  const { channels: count, sampleRate, blockAlign, bits } = format;
  if (count < 1 || count > MAX_CHANNELS) throw new Error(`Unsupported channel count: ${count}.`);
  if (sampleRate < 1) throw new Error('The sample rate is zero.');
  const read = reader(view, format);
  const width = bits / 8;
  if (blockAlign !== width * count) throw new Error('The fmt chunk does not add up.');
  const frames = Math.floor(data.size / blockAlign);
  if (frames === 0) throw new Error('The file holds no audio.');

  const channels = Array.from({ length: count }, () => new Float32Array(frames));
  for (let n = 0; n < frames; n++) {
    for (let c = 0; c < count; c++) {
      channels[c]![n] = read(data.start + n * blockAlign + c * width);
    }
  }
  return { sampleRate, channels, bits, format: format.tag === FLOAT ? 'float' : 'pcm' };
}

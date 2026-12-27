import { MIP_LEVELS, MIP_SIZE } from '../dsp/table.ts';

export interface VoiceTable {
  readonly count: number;
  readonly mips: Float32Array;
  /** The pitch the mip levels were band-limited for. */
  readonly hz: number;
}

export type VoiceMessage =
  | ({ readonly type: 'table' } & VoiceTable)
  | { readonly type: 'scan'; readonly rate: number }
  | { readonly type: 'smooth'; readonly on: boolean }
  | { readonly type: 'seek' }
  | { readonly type: 'active'; readonly on: boolean };

interface Slot {
  table: VoiceTable | null;
  level: number;
  /** The wave played when stepping. */
  wave: number;
}

const FADE_SECONDS = 0.02;
const SMOOTH_SECONDS = 0.01;

const clamp = (p: number) => (p > 0 ? Math.min(1, p) : 0);

export class TableVoice {
  private readonly sampleRate: number;
  private readonly fadeLength: number;
  private readonly smoothing: number;
  private current: Slot = { table: null, level: 0, wave: 0 };
  private old: Slot = { table: null, level: 0, wave: 0 };
  // A table that arrives during a fade waits for it to end, so the output never jumps.
  private pending: VoiceTable | null = null;
  private fade = 0;
  private phase = 0;
  private frequency = 0;
  private at = 0;
  private target = 0;
  private lastParam = Number.NaN;
  private scanRate = 0;
  private scanTime = 0;
  private scanStarting = false;
  private smooth = true;
  private snap = true;

  constructor(sampleRate: number) {
    this.sampleRate = sampleRate;
    this.fadeLength = Math.round(FADE_SECONDS * sampleRate);
    this.smoothing = 1 - Math.exp(-1 / (SMOOTH_SECONDS * sampleRate));
  }

  get position(): number {
    return this.at;
  }

  setTable(table: VoiceTable): void {
    if (this.old.table) this.pending = table;
    else this.begin(table);
  }

  setScan(rate: number): void {
    const next = Math.max(rate, 0);
    if (next > 0 && this.scanRate === 0) this.scanStarting = true;
    if (next === 0 && this.scanRate > 0) this.target = this.at;
    this.scanRate = next;
  }

  setSmooth(on: boolean): void {
    if (!on && this.smooth) this.latch();
    this.smooth = on;
  }

  /** Takes the position parameter again, even when its value has not changed since a scan. */
  seek(): void {
    this.lastParam = Number.NaN;
  }

  /** For waking from silence: nothing should fade or glide from what was last heard. */
  settle(): void {
    if (this.pending) this.current.table = this.pending;
    this.pending = null;
    this.old.table = null;
    this.snap = true;
  }

  render(output: Float32Array, frequency: number, position: number): void {
    this.frequency = frequency;
    if ((this.scanRate === 0 || this.scanStarting) && position !== this.lastParam) {
      this.target = clamp(position);
      this.lastParam = position;
    }
    this.setLevel(this.current);
    this.setLevel(this.old);
    if (this.snap) {
      this.at = this.target;
      this.latch();
      this.snap = false;
    }
    if (this.scanStarting) {
      this.scanTime = this.at;
      this.scanStarting = false;
    }

    const step = frequency / this.sampleRate;
    const scanStep = (2 * this.scanRate) / this.sampleRate;
    for (let n = 0; n < output.length; n++) {
      if (this.scanRate > 0) {
        this.at = this.scanTime <= 1 ? this.scanTime : 2 - this.scanTime;
        this.scanTime = (this.scanTime + scanStep) % 2;
      } else {
        this.at += (this.target - this.at) * this.smoothing;
      }

      let value = this.read(this.current);
      if (this.old.table) {
        const from = this.read(this.old);
        value = from + (value - from) * (this.fade / this.fadeLength);
        if (++this.fade >= this.fadeLength) this.endFade();
      }
      output[n] = value;

      this.phase += step;
      if (this.phase >= 1) {
        this.phase -= Math.floor(this.phase);
        this.latch();
      }
    }
  }

  private begin(table: VoiceTable): void {
    if (this.current.table) {
      const spare = this.old;
      this.old = this.current;
      this.current = spare;
      this.fade = 0;
    }
    this.current.table = table;
    this.setLevel(this.current);
    this.latchSlot(this.current);
  }

  private endFade(): void {
    this.old.table = null;
    const next = this.pending;
    this.pending = null;
    if (next) this.begin(next);
  }

  private setLevel(slot: Slot): void {
    if (!slot.table) return;
    // The tolerance keeps a float32 copy of the table's own pitch on level 0.
    const level = Math.ceil(Math.log2(this.frequency / slot.table.hz) - 1e-4);
    slot.level = level > 0 ? Math.min(MIP_LEVELS - 1, level) : 0;
  }

  private latch(): void {
    this.latchSlot(this.current);
    this.latchSlot(this.old);
  }

  private latchSlot(slot: Slot): void {
    if (slot.table) slot.wave = Math.round(this.at * (slot.table.count - 1));
  }

  private read(slot: Slot): number {
    const table = slot.table;
    if (!table) return 0;
    const x = this.phase * MIP_SIZE;
    const floor = Math.floor(x);
    const t = x - floor;
    const i = floor % MIP_SIZE;
    const j = (i + 1) % MIP_SIZE;
    const mips = table.mips;

    const w = this.smooth ? this.at * (table.count - 1) : slot.wave;
    const wave = Math.floor(w);
    const a = (wave * MIP_LEVELS + slot.level) * MIP_SIZE;
    let value = mips[a + i]! + (mips[a + j]! - mips[a + i]!) * t;
    if (w > wave) {
      const b = a + MIP_LEVELS * MIP_SIZE;
      const upper = mips[b + i]! + (mips[b + j]! - mips[b + i]!) * t;
      value += (upper - value) * (w - wave);
    }
    return value;
  }
}

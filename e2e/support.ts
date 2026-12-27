import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import { test as base, expect } from '@playwright/test';
import { encodeWav } from '../src/export/wav.ts';

export { expect };

declare global {
  interface Window {
    __tap?: AnalyserNode[];
  }
}

interface Options {
  /** Puts an analyser on each channel of the audio output. */
  tap: boolean;
  blockStorage: boolean;
  ignoreConsole: RegExp | null;
}

export const test = base.extend<Options & { app: Page }>({
  tap: [false, { option: true }],
  blockStorage: [false, { option: true }],
  ignoreConsole: [null, { option: true }],
  app: async ({ page, tap, blockStorage, ignoreConsole }, use) => {
    const problems: string[] = [];
    page.on('console', (message) => {
      const type = message.type();
      const text = message.text();
      if (type !== 'error' && type !== 'warning') return;
      if (text.includes('GL Driver') || ignoreConsole?.test(text)) return;
      problems.push(`${type}: ${text.slice(0, 500)}`);
    });
    page.on('pageerror', (error) => problems.push(`pageerror: ${error.message.slice(0, 500)}`));
    if (tap) await page.addInitScript(installTap);
    if (blockStorage) {
      await page.addInitScript(() => {
        Storage.prototype.setItem = () => {
          throw new Error('blocked');
        };
      });
    }
    await page.goto('/');
    await ready(page);
    await use(page);
    expect(problems, 'console errors, warnings and page errors').toEqual([]);
  },
});

async function ready(page: Page) {
  await expect(page.locator('canvas')).toBeVisible({ timeout: 45_000 });
}

export async function reload(page: Page) {
  await page.reload();
  await ready(page);
}

/** The session is written 300 ms after the last change, with nothing on the page to show it. */
export async function waitForSave(page: Page) {
  await page.waitForTimeout(700);
}

export const fileName = (page: Page) => page.locator('.file-name');
export const readout = (page: Page) => page.locator('.readout');
export const exportButton = (page: Page) => page.locator('button.accent');

export async function readName(page: Page): Promise<string> {
  return (await fileName(page).innerText()).trim();
}

export async function undo(page: Page) {
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
}

/** Clicks an input by id, including ones that are visually hidden or in a closed popover. */
export async function choose(page: Page, id: string) {
  await page.locator(`[id="${id}"]`).evaluate((element) => (element as HTMLElement).click());
}

export async function chooseKind(page: Page, kind: 'single' | 'wavetable' | 'loop') {
  await choose(page, `kind-${kind}`);
  await expect(page.locator(`#kind-${kind}`)).toBeChecked();
}

export async function pickTarget(page: Page, target: 'digitakt2' | 'tonverk' | 'both' | 'custom') {
  await choose(page, `export-${target}`);
  await expect(page.locator(`#export-${target}`)).toBeChecked();
}

/** For tests that need silence after a style, a preset or Randomise. */
export async function autoPlayOff(page: Page) {
  const box = page.locator('#auto-play');
  if (await box.isChecked()) await choose(page, 'auto-play');
  await expect(box).not.toBeChecked();
}

/**
 * Waits for a scroll made by the page itself to start and finish. Counted in rendered frames, as a
 * busy machine can take seconds to draw one.
 */
export async function scrollSettled(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        let last = scrollY;
        let since = performance.now();
        let frames = 0;
        let request = 0;
        const limit = setTimeout(() => {
          cancelAnimationFrame(request);
          reject(new Error('The page did not stop scrolling within 60 s'));
        }, 60_000);
        const tick = () => {
          if (scrollY === last) frames++;
          else {
            last = scrollY;
            since = performance.now();
            frames = 0;
          }
          if (frames >= 5 && performance.now() - since >= 300) {
            clearTimeout(limit);
            resolve();
          } else request = requestAnimationFrame(tick);
        };
        request = requestAnimationFrame(tick);
      }),
  );
}

export async function setSlider(page: Page, id: string, value: number) {
  await page.locator(`[id="${id}"]`).evaluate((element, next) => {
    (element as HTMLInputElement).value = String(next);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

export async function centre(locator: Locator) {
  await locator.evaluate((element) => element.scrollIntoView({ block: 'center' }));
}

/** Drags a range input from its thumb to a fraction of its width. */
export async function dragSlider(page: Page, slider: Locator, fraction: number) {
  await centre(slider);
  const box = (await slider.boundingBox())!;
  const at = await slider.evaluate((element) => {
    const input = element as HTMLInputElement;
    return (input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min));
  });
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 11 + at * (box.width - 22), y);
  await page.mouse.down();
  await page.mouse.move(box.x + fraction * box.width, y, { steps: 8 });
  await page.mouse.up();
}

export async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

/** The space between the Export button and the transport, negative when they overlap. */
export async function exportGap(page: Page): Promise<number> {
  return page.evaluate(() => {
    scrollTo(0, 0);
    const top = document.querySelector('.transport')!.getBoundingClientRect().top;
    return top - document.querySelector('.accent')!.getBoundingClientRect().bottom;
  });
}

export async function download(page: Page, button: Locator) {
  const [event] = await Promise.all([
    page.waitForEvent('download', { timeout: 30_000 }),
    button.click(),
  ]);
  return { name: event.suggestedFilename(), bytes: await readFile(await event.path()) };
}

export interface Wav {
  /** 1 is PCM, 3 is float. */
  code: number;
  channels: number;
  sampleRate: number;
  bits: number;
  frames: number;
  samples: Float64Array[];
  chunks: string[];
}

export function parseWav(input: Uint8Array): Wav {
  const bytes = Buffer.from(input);
  expect(bytes.toString('latin1', 0, 4)).toBe('RIFF');
  expect(bytes.toString('latin1', 8, 12)).toBe('WAVE');
  const chunks = new Map<string, Buffer>();
  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = bytes.readUInt32LE(at + 4);
    chunks.set(bytes.toString('latin1', at, at + 4), bytes.subarray(at + 8, at + 8 + size));
    at += 8 + size + (size % 2);
  }
  const format = chunks.get('fmt ')!;
  const data = chunks.get('data')!;
  const code = format.readUInt16LE(0);
  const channels = format.readUInt16LE(2);
  const bits = format.readUInt16LE(14);
  const width = bits / 8;
  const frames = data.length / (width * channels);
  const read = (at: number) => {
    if (code === 3) return data.readFloatLE(at);
    return data.readIntLE(at, width) / 2 ** (bits - 1);
  };
  const samples = Array.from({ length: channels }, (_, c) =>
    Float64Array.from({ length: frames }, (_, i) => read((i * channels + c) * width)),
  );
  return {
    code,
    channels,
    sampleRate: format.readUInt32LE(4),
    bits,
    frames,
    samples,
    chunks: [...chunks.keys()],
  };
}

function installTap() {
  const connect = AudioNode.prototype.connect as (...args: unknown[]) => AudioNode;
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    if (args[0] === this.context.destination && !window.__tap) {
      // Upmixes a mono signal the way the destination does, before splitting it.
      const stereo = this.context.createGain();
      stereo.channelCount = 2;
      stereo.channelCountMode = 'explicit';
      const splitter = this.context.createChannelSplitter(2);
      window.__tap = [0, 1].map((channel) => {
        const analyser = this.context.createAnalyser();
        analyser.fftSize = 32768;
        analyser.smoothingTimeConstant = 0;
        connect.call(splitter, analyser, channel);
        return analyser;
      });
      connect.call(stereo, splitter);
      connect.call(this, stereo);
    }
    return connect.apply(this, args);
  } as typeof AudioNode.prototype.connect;
}

export interface Measure {
  rms: [number, number];
  /** RMS of left minus right. */
  difference: number;
  peak: number;
  /** Level of the left channel at each frequency asked for, in dB. */
  levels: number[];
  /** Mean harmonic number of `fundamental`, weighted by level. */
  brightness: number;
}

/** Reads the latest `size` samples from the tap. Needs the `tap` option. */
export async function measure(
  page: Page,
  frequencies: number[] = [],
  { fundamental = 0, size = 32768 } = {},
): Promise<Measure> {
  return page.evaluate(
    ({ frequencies, fundamental, size }) => {
      const silent = { rms: [0, 0] as [number, number], difference: 0, peak: 0 };
      if (!window.__tap) return { ...silent, levels: frequencies.map(() => -180), brightness: 0 };
      const rate = window.__tap[0]!.context.sampleRate;
      const [left, right] = window.__tap.map((analyser) => {
        const all = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(all);
        return all.slice(all.length - size);
      }) as [Float32Array, Float32Array];
      const level = (hz: number) => {
        let re = 0;
        let im = 0;
        let weight = 0;
        for (let i = 0; i < size; i++) {
          const window_ = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
          re += left[i]! * window_ * Math.cos((2 * Math.PI * hz * i) / rate);
          im += left[i]! * window_ * Math.sin((2 * Math.PI * hz * i) / rate);
          weight += window_;
        }
        return (2 * Math.hypot(re, im)) / weight;
      };
      let squareLeft = 0;
      let squareRight = 0;
      let squareDifference = 0;
      let peak = 0;
      for (let i = 0; i < size; i++) {
        squareLeft += left[i]! ** 2;
        squareRight += right[i]! ** 2;
        squareDifference += (left[i]! - right[i]!) ** 2;
        peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
      }
      let weighted = 0;
      let total = 0;
      for (let k = 1; fundamental > 0 && k <= 120; k++) {
        const amount = level(fundamental * k);
        weighted += k * amount;
        total += amount;
      }
      return {
        rms: [Math.sqrt(squareLeft / size), Math.sqrt(squareRight / size)] as [number, number],
        difference: Math.sqrt(squareDifference / size),
        peak,
        levels: frequencies.map((hz) => 20 * Math.log10(level(hz) + 1e-9)),
        brightness: total > 0 ? weighted / total : 0,
      };
    },
    { frequencies, fundamental, size },
  );
}

const RATE = 48_000;

function wavFile(name: string, samples: Float64Array) {
  const bytes = encodeWav(samples, { sampleRate: RATE, format: 'pcm16', channels: 1 });
  return { name, mimeType: 'audio/wav', buffer: Buffer.from(bytes) };
}

export function recordings() {
  // A 110 Hz tone whose upper harmonics fade in over two seconds.
  const tone = Float64Array.from({ length: RATE * 2 }, (_, i) => {
    const t = i / RATE;
    let sum = Math.sin(2 * Math.PI * 110 * t);
    for (let k = 2; k <= 20; k++) sum += ((t / 2) * Math.sin(2 * Math.PI * 110 * k * t)) / k;
    return sum * 0.3;
  });
  let seed = 1;
  const noise = Float64Array.from({ length: RATE }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return (seed / 2_147_483_647 - 0.5) * 0.8;
  });
  return {
    bright: wavFile('bright-a2.wav', tone),
    noise: wavFile('noise.wav', noise),
    broken: { name: 'broken.wav', mimeType: 'audio/wav', buffer: Buffer.from('not audio at all') },
  };
}

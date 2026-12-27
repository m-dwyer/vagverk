import { longLoopSteps, loopPeaks } from '../dsp/stack.ts';
import { NO_STACK } from '../model/stack.ts';
import type { Sound } from '../model/table.ts';
import type { StackData } from './stack-renderer.ts';

export interface WorkerRequest {
  readonly id: number;
  readonly sound: Sound | null; // null: cancel
}

export interface WorkerResult {
  readonly id: number;
  readonly data: StackData;
  readonly final: boolean;
}

const SAMPLE_RATE = 48000;
const PEAK_COLUMNS = 480;

let newest = 0;

const channel = new MessageChannel();
let resume: (() => void) | null = null;
channel.port1.onmessage = () => resume?.();

/** Lets a newer request or a cancel arrive between voices. */
function pause(): Promise<void> {
  return new Promise((resolve) => {
    resume = resolve;
    channel.port2.postMessage(null);
  });
}

async function run(id: number, sound: Sound): Promise<void> {
  const stack = sound.stack ?? NO_STACK;
  const passes: Sound[] = stack.seconds > 1 ? [{ ...sound, stack: { ...stack, seconds: 1 } }] : [];
  passes.push({ ...sound, stack });
  for (const [i, pass] of passes.entries()) {
    const steps = longLoopSteps(pass, SAMPLE_RATE, 'matched');
    let step = steps.next();
    while (!step.done) {
      await pause();
      if (id !== newest) return;
      step = steps.next();
    }
    const { left, right, plan } = step.value;
    const data: StackData = {
      left: new Float32Array(left),
      right: new Float32Array(right),
      peaks: loopPeaks(left, right, PEAK_COLUMNS),
      plan,
      midi: sound.recipe.midi,
    };
    const result: WorkerResult = { id, data, final: i === passes.length - 1 };
    const transfer = [data.left, data.right, data.peaks].map((a) => a.buffer as ArrayBuffer);
    postMessage(result, { transfer });
  }
}

// One pause is outstanding at a time, so a new job starts only after the old one has seen it.
let queue = Promise.resolve();

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const { id, sound } = event.data;
  newest = id;
  if (!sound) return;
  queue = queue.then(() => (id === newest ? run(id, sound) : undefined));
});

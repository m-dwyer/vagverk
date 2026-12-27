import type { LongPlan } from '../dsp/stack.ts';
import type { Sound } from '../model/table.ts';
import type { WorkerRequest, WorkerResult } from './stack.worker.ts';

export interface StackData {
  left: Float32Array;
  right: Float32Array;
  peaks: Float32Array;
  plan: LongPlan;
  midi: number;
}

export interface StackRenderer {
  request(sound: Sound): void;
  cancel(): void;
  destroy(): void;
}

export function createStackRenderer(
  onData: (data: StackData, sound: Sound, final: boolean) => void,
): StackRenderer {
  let worker: Worker | null = null;
  let latest: Sound | null = null;
  let id = 0;

  const post = (message: WorkerRequest) => worker?.postMessage(message);

  function start(): Worker {
    const created = new Worker(new URL('./stack.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent<WorkerResult>) => {
      const result = event.data;
      if (result.id === id && latest) onData(result.data, latest, result.final);
    };
    return created;
  }

  return {
    request(sound) {
      worker ??= start();
      latest = sound;
      post({ id: ++id, sound });
    },
    cancel() {
      latest = null;
      post({ id: ++id, sound: null });
    },
    destroy() {
      latest = null;
      worker?.terminate();
      worker = null;
    },
  };
}

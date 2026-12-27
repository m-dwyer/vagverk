import type { TableData } from '../dsp/table.ts';
import type { Recipe } from '../model/recipe.ts';
import type { Table } from '../model/table.ts';
import type { WorkerRequest, WorkerResult } from './table.worker.ts';

export interface TableRequest {
  recipe: Recipe;
  end: Recipe;
  table: Table;
  alignEach: boolean;
}

export interface TableRenderer {
  request(r: TableRequest): void;
  cancel(): void;
  destroy(): void;
}

export function createTableRenderer(
  onData: (data: TableData, request: TableRequest, final: boolean) => void,
): TableRenderer {
  let worker: Worker | null = null;
  let latest: TableRequest | null = null;
  let id = 0;

  const post = (message: WorkerRequest) => worker?.postMessage(message);

  function start(): Worker {
    const created = new Worker(new URL('./table.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent<WorkerResult>) => {
      const result = event.data;
      if (result.id === id && latest) onData(result.data, latest, result.final);
    };
    return created;
  }

  return {
    request(r) {
      worker ??= start();
      latest = r;
      post({ id: ++id, request: r });
    },
    cancel() {
      latest = null;
      post({ id: ++id, request: null });
    },
    destroy() {
      latest = null;
      worker?.terminate();
      worker = null;
    },
  };
}

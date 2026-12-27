import { renderWaves, type TableData, tableData } from '../dsp/table.ts';
import { midiToHz } from '../model/pitch.ts';
import type { TableRequest } from './table-renderer.ts';

export interface WorkerRequest {
  readonly id: number;
  readonly request: TableRequest | null; // null: cancel
}

export interface WorkerResult {
  readonly id: number;
  readonly data: TableData;
  readonly final: boolean;
}

const FIRST_PASS = 8;

let newest = 0;

const channel = new MessageChannel();
let resume: (() => void) | null = null;
channel.port1.onmessage = () => resume?.();

/** Lets a newer request or a cancel arrive between waves. */
function pause(): Promise<void> {
  return new Promise((resolve) => {
    resume = resolve;
    channel.port2.postMessage(null);
  });
}

async function run(id: number, { recipe, end, table, alignEach }: TableRequest): Promise<void> {
  const counts = table.waves > FIRST_PASS ? [FIRST_PASS, table.waves] : [table.waves];
  for (const count of counts) {
    const tones = [];
    for (const tone of renderWaves(recipe, end, table, count)) {
      tones.push(tone);
      await pause();
      if (id !== newest) return;
    }
    const data = tableData(tones, midiToHz(recipe.midi), alignEach);
    const result: WorkerResult = { id, data, final: count === table.waves };
    const transfer = [data.mips, data.shapes, data.bars].map((a) => a.buffer as ArrayBuffer);
    postMessage(result, { transfer });
  }
}

// One pause is outstanding at a time, so a new job starts only after the old one has seen it.
let queue = Promise.resolve();

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const { id, request } = event.data;
  newest = id;
  if (!request) return;
  queue = queue.then(() => (id === newest ? run(id, request) : undefined));
});

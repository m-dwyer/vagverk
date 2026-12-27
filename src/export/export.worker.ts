import type { ExportRequest, ExportResult } from './run.ts';
import { executeJob } from './run.ts';

self.addEventListener('message', (event: MessageEvent<ExportRequest>) => {
  const { id, job } = event.data;
  try {
    const file = executeJob(job);
    const result: ExportResult = { id, file };
    postMessage(result, { transfer: [file.bytes.buffer] });
  } catch (error) {
    const result: ExportResult = { id, error: String(error) };
    postMessage(result);
  }
});

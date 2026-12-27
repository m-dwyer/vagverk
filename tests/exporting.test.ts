import { describe, expect, it, vi } from 'vitest';
import type { ExportJob } from '../src/export/run.ts';
import { createExporting } from '../src/state/exporting.ts';

vi.mock('../src/export/download.ts', () => ({ download: vi.fn() }));
vi.mock('../src/export/run.ts', () => ({
  runExport: vi.fn(async () => ({ name: 'sound.wav', bytes: new Uint8Array(), mime: '' })),
}));

describe('exporting', () => {
  it('reports the name of the downloaded file', async () => {
    const failed = vi.fn();
    const done = vi.fn();
    const job = { kind: 'octaves' } as ExportJob;
    createExporting(failed, done).run(job);
    await vi.waitFor(() => expect(done).toHaveBeenCalledWith('sound.wav', job));
    expect(failed).not.toHaveBeenCalled();
  });
});

import { createSignal } from 'solid-js';
import { download } from '../export/download.ts';
import type { ExportJob } from '../export/run.ts';
import { runExport } from '../export/run.ts';

export function createExporting(
  onFailure: () => void,
  onSuccess: (name: string, job: ExportJob) => void,
) {
  const [exporting, setExporting] = createSignal(false);
  // Kept beside the signal, which still holds the old value right after a write.
  let busy = false;

  return {
    exporting,
    run(job: ExportJob) {
      if (busy) return;
      busy = true;
      setExporting(true);
      void runExport(job)
        .then((file) => {
          download(file);
          onSuccess(file.name, job);
        })
        .catch(onFailure)
        .finally(() => {
          busy = false;
          setExporting(false);
        });
    },
  };
}

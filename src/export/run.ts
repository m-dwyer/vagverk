import type { Recipe } from '../model/recipe.ts';
import type { Shot } from '../model/shot.ts';
import { isStacked, NO_STACK } from '../model/stack.ts';
import type { Sound } from '../model/table.ts';
import { isMoving } from '../model/table.ts';
import { exportOctaves } from './octaves.ts';
import type { ExportFile, PackFormat, PackItem } from './pack.ts';
import { exportBoth, exportPack, exportSingle } from './pack.ts';
import type { ShotTarget } from './shot.ts';
import { exportKit, exportKitChain, exportShot } from './shot.ts';
import { exportStack } from './stack.ts';
import type { TableOptions, TableTarget } from './table.ts';
import { exportChain, exportTable } from './table.ts';
import type { ExportFormat } from './targets.ts';
import { TARGETS } from './targets.ts';

export type ExportJob =
  | {
      kind: 'sound';
      sound: Sound;
      target: TableTarget | 'both';
      options: TableOptions;
      custom: ExportFormat;
    }
  | { kind: 'octaves'; sound: Sound }
  | {
      kind: 'pack';
      items: readonly PackItem[];
      format: PackFormat;
      label: string;
      presetsJson: string;
      options: TableOptions;
    }
  | {
      kind: 'chain';
      recipes: readonly Recipe[];
      target: TableTarget | 'both';
      options: TableOptions;
      custom: ExportFormat;
    }
  | { kind: 'shot'; shot: Shot; recipe: Recipe; target: ShotTarget; custom: ExportFormat }
  | {
      kind: 'kit';
      shots: readonly Shot[];
      recipe: Recipe;
      chain: boolean;
      target: ShotTarget;
      custom: ExportFormat;
    };

export interface ExportRequest {
  readonly id: number;
  readonly job: ExportJob;
}

export type ExportResult =
  | { readonly id: number; readonly file: ExportFile }
  | { readonly id: number; readonly error: string };

export function executeJob(job: ExportJob): ExportFile {
  switch (job.kind) {
    case 'sound': {
      const { sound, target, options, custom } = job;
      if (isStacked(sound.stack ?? NO_STACK)) return exportStack(sound, target, custom);
      if (isMoving(sound.table)) return exportTable(sound, target, options, custom);
      if (target === 'both') return exportBoth(sound.recipe);
      return exportSingle(sound.recipe, target === 'custom' ? custom : TARGETS[target].format);
    }
    case 'octaves':
      return exportOctaves(job.sound);
    case 'pack':
      return exportPack(job.items, job.format, job.label, job.presetsJson, job.options);
    case 'chain':
      return exportChain(job.recipes, job.target, job.options, job.custom);
    case 'shot':
      return exportShot(job.shot, job.recipe, job.target, job.custom);
    case 'kit':
      return (job.chain ? exportKitChain : exportKit)(
        job.shots,
        job.recipe,
        job.target,
        job.custom,
      );
  }
}

interface Pending {
  job: ExportJob;
  resolve: (file: ExportFile) => void;
  reject: (error: unknown) => void;
}

const pending = new Map<number, Pending>();
let worker: Worker | null = null;
let answered = false;
let unavailable = false;
let lastId = 0;

function runDirectly({ job, resolve, reject }: Pending): void {
  try {
    resolve(executeJob(job));
  } catch (error) {
    reject(error);
  }
}

function fail(): void {
  const waiting = [...pending.values()];
  pending.clear();
  worker?.terminate();
  worker = null;
  if (answered) {
    answered = false;
    for (const { reject } of waiting) reject(new Error('The export worker failed'));
    return;
  }
  unavailable = true;
  waiting.forEach(runDirectly);
}

function start(): Worker | null {
  try {
    const created = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
    created.onmessage = (event: MessageEvent<ExportResult>) => {
      const result = event.data;
      answered = true;
      const waiting = pending.get(result.id);
      if (!waiting) return;
      pending.delete(result.id);
      if ('file' in result) waiting.resolve(result.file);
      else waiting.reject(new Error(result.error));
    };
    created.onerror = fail;
    return created;
  } catch {
    unavailable = true;
    return null;
  }
}

export function runExport(job: ExportJob): Promise<ExportFile> {
  return new Promise((resolve, reject) => {
    if (!unavailable) worker ??= start();
    if (!worker) {
      runDirectly({ job, resolve, reject });
      return;
    }
    const request: ExportRequest = { id: ++lastId, job };
    worker.postMessage(request);
    pending.set(request.id, { job, resolve, reject });
  });
}

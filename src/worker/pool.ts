import type {
  WorkerIncomingMessage,
  WorkerOutgoingMessage,
  WorkerPresetOutput
} from './processor.worker';
import type { RenderOptions } from '../core/render';

export interface PoolTask {
  imageId: string;
  fileName: string;
  fileBlob: Blob;
  presets: Array<{
    presetId: string;
    platform: string;
    renderOptions: RenderOptions;
  }>;
}

export interface PoolCallbacks {
  onPresetDone: (imageId: string, output: WorkerPresetOutput) => void;
  onImageDone: (
    imageId: string,
    originalThumbBlob: Blob,
    originalWidth: number,
    originalHeight: number
  ) => void;
  onImageError: (imageId: string, error: string) => void;
}

export class ImageWorkerPool {
  private workers: Worker[] = [];
  private currentJobId = '';
  private cancelled = false;

  private getConcurrency(): number {
    const cores =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency
        ? navigator.hardwareConcurrency
        : 4;
    return Math.min(4, Math.max(1, cores - 1));
  }

  private ensureWorkers(count: number): void {
    while (this.workers.length < count) {
      const worker = new Worker(
        new URL('./processor.worker.ts', import.meta.url),
        { type: 'module' }
      );
      this.workers.push(worker);
    }
  }

  public cancelCurrentBatch(): void {
    if (!this.currentJobId) return;
    this.cancelled = true;
    const cancelMsg: WorkerIncomingMessage = {
      type: 'cancel-job',
      jobId: this.currentJobId
    };
    for (const w of this.workers) {
      w.postMessage(cancelMsg);
    }
  }

  public async runBatch(
    tasks: PoolTask[],
    callbacks: PoolCallbacks
  ): Promise<void> {
    if (tasks.length === 0) return;

    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.currentJobId = jobId;
    this.cancelled = false;

    const concurrency = Math.min(this.getConcurrency(), tasks.length);
    this.ensureWorkers(concurrency);

    let nextIndex = 0;

    const runWorkerLoop = (worker: Worker): Promise<void> => {
      return new Promise((resolve) => {
        const dispatchNext = () => {
          if (this.cancelled || nextIndex >= tasks.length) {
            worker.onmessage = null;
            resolve();
            return;
          }

          const task = tasks[nextIndex++];
          const req: WorkerIncomingMessage = {
            type: 'process-image',
            jobId,
            imageId: task.imageId,
            fileName: task.fileName,
            fileBlob: task.fileBlob,
            presets: task.presets
          };
          worker.postMessage(req);
        };

        worker.onmessage = (event: MessageEvent<WorkerOutgoingMessage>) => {
          const msg = event.data;
          if (msg.jobId !== jobId) return;

          if (msg.type === 'preset-done') {
            callbacks.onPresetDone(msg.imageId, msg.result);
          } else if (msg.type === 'image-done') {
            callbacks.onImageDone(
              msg.imageId,
              msg.originalThumbBlob,
              msg.originalWidth,
              msg.originalHeight
            );
            dispatchNext();
          } else if (msg.type === 'image-error') {
            callbacks.onImageError(msg.imageId, msg.error);
            dispatchNext();
          }
        };

        dispatchNext();
      });
    };

    const activeWorkers = this.workers.slice(0, concurrency);
    await Promise.all(activeWorkers.map((w) => runWorkerLoop(w)));
  }
}

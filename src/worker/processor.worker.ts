import { loadImageBitmap } from '../core/load';
import { renderPresetImage, type RenderOptions } from '../core/render';
import { buildOutputFilename } from '../core/naming';

export interface WorkerJobRequest {
  type: 'process-image';
  jobId: string;
  imageId: string;
  fileName: string;
  fileBlob: Blob;
  presets: Array<{
    presetId: string;
    platform: string;
    renderOptions: RenderOptions;
  }>;
}

export interface WorkerCancelRequest {
  type: 'cancel-job';
  jobId: string;
}

export type WorkerIncomingMessage = WorkerJobRequest | WorkerCancelRequest;

export interface WorkerPresetOutput {
  presetId: string;
  platform: string;
  outputFileName: string;
  fullBytes: ArrayBuffer;
  previewBlob: Blob;
  byteSize: number;
  width: number;
  height: number;
  qualityUsed: number;
  exceededMaxBytes: boolean;
}

export interface WorkerProgressResponse {
  type: 'preset-done';
  jobId: string;
  imageId: string;
  result: WorkerPresetOutput;
}

export interface WorkerImageDoneResponse {
  type: 'image-done';
  jobId: string;
  imageId: string;
  originalThumbBlob: Blob;
  originalWidth: number;
  originalHeight: number;
}

export interface WorkerErrorResponse {
  type: 'image-error';
  jobId: string;
  imageId: string;
  error: string;
}

export type WorkerOutgoingMessage =
  | WorkerProgressResponse
  | WorkerImageDoneResponse
  | WorkerErrorResponse;

const cancelledJobs = new Set<string>();

self.onmessage = async (event: MessageEvent<WorkerIncomingMessage>) => {
  const msg = event.data;

  if (msg.type === 'cancel-job') {
    cancelledJobs.add(msg.jobId);
    return;
  }

  if (msg.type === 'process-image') {
    const { jobId, imageId, fileName, fileBlob, presets } = msg;
    if (cancelledJobs.has(jobId)) return;

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await loadImageBitmap(fileBlob);
      const origW = bitmap.width;
      const origH = bitmap.height;

      // Create 400px thumbnail of original image for before/after comparison
      const thumbW = Math.min(400, origW);
      const thumbH = Math.max(1, Math.round((origH * thumbW) / origW));
      const origThumbCanvas = new OffscreenCanvas(thumbW, thumbH);
      const origThumbCtx = origThumbCanvas.getContext('2d')!;
      origThumbCtx.imageSmoothingEnabled = true;
      origThumbCtx.imageSmoothingQuality = 'high';
      origThumbCtx.drawImage(bitmap, 0, 0, thumbW, thumbH);
      const originalThumbBlob = await origThumbCanvas.convertToBlob({
        type: 'image/webp',
        quality: 0.8
      });

      for (const item of presets) {
        if (cancelledJobs.has(jobId)) {
          break;
        }

        const rendered = await renderPresetImage(bitmap, item.renderOptions);
        const fullBuffer = await rendered.blob.arrayBuffer();
        const outputFileName = buildOutputFilename(
          fileName,
          item.presetId,
          rendered.width,
          rendered.height,
          item.renderOptions.format
        );

        const progressMsg: WorkerProgressResponse = {
          type: 'preset-done',
          jobId,
          imageId,
          result: {
            presetId: item.presetId,
            platform: item.platform,
            outputFileName,
            fullBytes: fullBuffer,
            previewBlob: rendered.previewBlob,
            byteSize: fullBuffer.byteLength,
            width: rendered.width,
            height: rendered.height,
            qualityUsed: rendered.qualityUsed,
            exceededMaxBytes: rendered.exceededMaxBytes
          }
        };

        (self as unknown as DedicatedWorkerGlobalScope).postMessage(
          progressMsg,
          [fullBuffer]
        );
      }

      if (!cancelledJobs.has(jobId)) {
        const doneMsg: WorkerImageDoneResponse = {
          type: 'image-done',
          jobId,
          imageId,
          originalThumbBlob,
          originalWidth: origW,
          originalHeight: origH
        };
        (self as unknown as DedicatedWorkerGlobalScope).postMessage(doneMsg);
      }
    } catch (err) {
      const errMsg: WorkerErrorResponse = {
        type: 'image-error',
        jobId,
        imageId,
        error: err instanceof Error ? err.message : 'Unknown processing error'
      };
      (self as unknown as DedicatedWorkerGlobalScope).postMessage(errMsg);
    } finally {
      if (bitmap) {
        bitmap.close();
      }
    }
  }
};

import { countCsvDataRows } from '../core/csv-classifier';
import { extractCsvTextsFromZip, parseMotionDataset } from '../core/csv-parser';
import type { CsvFileRole, ParsedMotionDataset } from '../types';
import type { DatasetWorkerPayload, DatasetWorkerRequest, DatasetWorkerResponse } from './dataset-parser.worker';

export interface ZipExtractionOutput {
  files: Partial<Record<CsvFileRole, { fileName: string; byteSize: number; rowCount: number; text: string }>>;
  ignoredCsvNames: string[];
}

interface PendingJob {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

/**
 * Manages a dedicated Web Worker for non-blocking ZIP extraction and CSV parsing.
 * Falls back to main-thread execution when Worker is unavailable (e.g., SSR/tests).
 */
export class DatasetParserClient {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private pending = new Map<number, PendingJob>();

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      this.worker = new Worker(new URL('./dataset-parser.worker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<DatasetWorkerResponse>) => {
        const msg = event.data;
        const job = this.pending.get(msg.requestId);
        if (!job) return;
        this.pending.delete(msg.requestId);

        if (msg.type === 'error') {
          job.reject(new Error(msg.message));
        } else {
          job.resolve(msg);
        }
      };
      this.worker.onerror = (event) => {
        const err = new Error(event.message || 'Lỗi Web Worker khi đọc dataset.');
        for (const job of this.pending.values()) {
          job.reject(err);
        }
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    return this.worker;
  }

  private run<T extends DatasetWorkerResponse>(
    request: DatasetWorkerPayload,
    transfer?: Transferable[],
  ): Promise<T> {
    const worker = this.ensureWorker();
    if (!worker) {
      return Promise.reject(new Error('WORKER_UNAVAILABLE'));
    }
    const requestId = this.nextRequestId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(requestId, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      const payload = { ...request, requestId } as DatasetWorkerRequest;
      if (transfer && transfer.length > 0) {
        worker.postMessage(payload, transfer);
      } else {
        worker.postMessage(payload);
      }
    });
  }

  async extractZip(file: File): Promise<ZipExtractionOutput> {
    const buffer = await file.arrayBuffer();
    if (typeof Worker !== 'undefined') {
      const res = await this.run<Extract<DatasetWorkerResponse, { type: 'zip-extracted' }>>(
        {
          type: 'extract-zip',
          zipBuffer: buffer,
          zipFileName: file.name,
        },
        [buffer],
      );
      return { files: res.files, ignoredCsvNames: res.ignoredCsvNames };
    }

    const result = extractCsvTextsFromZip(new Uint8Array(buffer));
    const files: ZipExtractionOutput['files'] = {};
    for (const [role, entry] of Object.entries(result.files) as [
      CsvFileRole,
      { fileName: string; byteSize: number; text: string } | undefined,
    ][]) {
      if (!entry) continue;
      files[role] = {
        fileName: entry.fileName,
        byteSize: entry.byteSize,
        rowCount: countCsvDataRows(entry.text),
        text: entry.text,
      };
    }
    return { files, ignoredCsvNames: result.ignoredCsvNames };
  }

  async parseDataset(input: {
    framesCsv: string;
    poseCsv: string;
    handCsv?: string | null;
  }): Promise<ParsedMotionDataset> {
    if (typeof Worker !== 'undefined') {
      const res = await this.run<Extract<DatasetWorkerResponse, { type: 'dataset-parsed' }>>({
        type: 'parse-dataset',
        framesCsv: input.framesCsv,
        poseCsv: input.poseCsv,
        handCsv: input.handCsv ?? null,
      });
      return res.dataset;
    }
    return parseMotionDataset(input);
  }

  dispose(): void {
    for (const job of this.pending.values()) {
      job.reject(new Error('Đã hủy tác vụ đọc dữ liệu.'));
    }
    this.pending.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

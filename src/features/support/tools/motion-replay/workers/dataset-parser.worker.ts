import { extractCsvTextsFromZip, parseMotionDataset } from '../core/csv-parser';
import { countCsvDataRows } from '../core/csv-classifier';
import type { CsvFileRole, DatasetCsvMeta, ParsedMotionDataset } from '../types';

export type DatasetWorkerPayload =
  | {
      type: 'extract-zip';
      zipBuffer: ArrayBuffer;
      zipFileName: string;
    }
  | {
      type: 'parse-dataset';
      framesCsv: string;
      poseCsv: string;
      handCsv?: string | null;
    };

export type DatasetWorkerRequest = DatasetWorkerPayload & { requestId: number };

export type DatasetWorkerResponse =
  | {
      type: 'zip-extracted';
      requestId: number;
      files: Partial<Record<CsvFileRole, { fileName: string; byteSize: number; rowCount: number; text: string }>>;
      ignoredCsvNames: string[];
    }
  | {
      type: 'dataset-parsed';
      requestId: number;
      dataset: ParsedMotionDataset;
      meta?: Partial<Record<CsvFileRole, DatasetCsvMeta>>;
    }
  | {
      type: 'error';
      requestId: number;
      message: string;
    };

function collectTransferables(dataset: ParsedMotionDataset): Transferable[] {
  const buffers = new Set<ArrayBuffer>();
  for (const seq of dataset.sequences) {
    buffers.add(seq.timestampsMs.buffer as ArrayBuffer);
    buffers.add(seq.poseImage.buffer as ArrayBuffer);
    buffers.add(seq.poseWorld.buffer as ArrayBuffer);
    buffers.add(seq.leftHandImage.buffer as ArrayBuffer);
    buffers.add(seq.rightHandImage.buffer as ArrayBuffer);
    buffers.add(seq.leftHandWorld.buffer as ArrayBuffer);
    buffers.add(seq.rightHandWorld.buffer as ArrayBuffer);
    buffers.add(seq.hasLeftHand.buffer as ArrayBuffer);
    buffers.add(seq.hasRightHand.buffer as ArrayBuffer);
  }
  return Array.from(buffers);
}

self.onmessage = (event: MessageEvent<DatasetWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'extract-zip') {
      const result = extractCsvTextsFromZip(new Uint8Array(msg.zipBuffer));
      const files: Partial<
        Record<CsvFileRole, { fileName: string; byteSize: number; rowCount: number; text: string }>
      > = {};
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
      const response: DatasetWorkerResponse = {
        type: 'zip-extracted',
        requestId: msg.requestId,
        files,
        ignoredCsvNames: result.ignoredCsvNames,
      };
      self.postMessage(response);
      return;
    }

    if (msg.type === 'parse-dataset') {
      const dataset = parseMotionDataset({
        framesCsv: msg.framesCsv,
        poseCsv: msg.poseCsv,
        handCsv: msg.handCsv,
      });
      const response: DatasetWorkerResponse = {
        type: 'dataset-parsed',
        requestId: msg.requestId,
        dataset,
      };
      (self as unknown as { postMessage: (message: unknown, transfer?: Transferable[]) => void }).postMessage(
        response,
        collectTransferables(dataset),
      );
    }
  } catch (err) {
    const response: DatasetWorkerResponse = {
      type: 'error',
      requestId: msg.requestId,
      message: err instanceof Error ? err.message : 'Lỗi không xác định khi xử lý dữ liệu.',
    };
    self.postMessage(response);
  }
};

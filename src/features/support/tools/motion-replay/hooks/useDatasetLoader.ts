import { useCallback, useEffect, useRef, useState } from 'react';
import { classifyCsvByHeaderAndName, countCsvDataRows } from '../core/csv-classifier';
import {
  CSV_ROLE_ORDER,
  type CsvFileRole,
  type FileSlotState,
  type ParsedMotionDataset,
} from '../types';
import { DatasetParserClient } from '../workers/dataset-parser-client';

interface StoredCsvText {
  text: string;
  fileName: string;
  byteSize: number;
  rowCount: number;
  source: 'file' | 'zip';
}

function createEmptySlot(role: CsvFileRole): FileSlotState {
  return {
    role,
    status: 'empty',
    fileName: null,
    byteSize: 0,
    rowCount: 0,
    errorMessage: null,
    source: null,
  };
}

function createEmptySlots(): Record<CsvFileRole, FileSlotState> {
  return {
    dataset_frames: createEmptySlot('dataset_frames'),
    pose_landmarks: createEmptySlot('pose_landmarks'),
    hand_landmarks: createEmptySlot('hand_landmarks'),
  };
}

export interface UseDatasetLoaderResult {
  slots: Record<CsvFileRole, FileSlotState>;
  dataset: ParsedMotionDataset | null;
  isParsing: boolean;
  globalError: string | null;
  intakeNotice: string | null;
  handleFiles: (files: FileList | File[], explicitRole?: CsvFileRole) => Promise<void>;
  removeFile: (role: CsvFileRole) => void;
  clearAll: () => void;
  retryParse: () => Promise<void>;
  getRawCsvTexts: () => { framesCsv: string | null; poseCsv: string | null; handCsv: string | null };
  dispose: () => void;
}

/**
 * Manages the 3 CSV file slots (ZIP, multi-CSV, or single-CSV), auto-classifies uploads,
 * automatically triggers Web Worker parsing when dataset_frames + pose_landmarks are ready,
 * and cleans up worker/typed-array memory on replacement or unmount.
 */
export function useDatasetLoader(): UseDatasetLoaderResult {
  const [slots, setSlots] = useState<Record<CsvFileRole, FileSlotState>>(createEmptySlots);
  const [dataset, setDataset] = useState<ParsedMotionDataset | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [intakeNotice, setIntakeNotice] = useState<string | null>(null);

  const clientRef = useRef<DatasetParserClient | null>(null);
  const buffersRef = useRef<Partial<Record<CsvFileRole, StoredCsvText>>>({});
  const parseEpochRef = useRef(0);

  const getClient = useCallback(() => {
    if (!clientRef.current) {
      clientRef.current = new DatasetParserClient();
    }
    return clientRef.current;
  }, []);

  const dispose = useCallback(() => {
    parseEpochRef.current++;
    clientRef.current?.dispose();
    clientRef.current = null;
    buffersRef.current = {};
  }, []);

  useEffect(() => {
    return () => {
      dispose();
    };
  }, [dispose]);

  const triggerAutoParse = useCallback(async () => {
    const frames = buffersRef.current.dataset_frames;
    const pose = buffersRef.current.pose_landmarks;
    const hand = buffersRef.current.hand_landmarks;

    if (!frames || !pose) {
      setDataset(null);
      setIsParsing(false);
      return;
    }

    const epoch = ++parseEpochRef.current;
    setIsParsing(true);
    setGlobalError(null);

    try {
      const parsed = await getClient().parseDataset({
        framesCsv: frames.text,
        poseCsv: pose.text,
        handCsv: hand?.text ?? null,
      });
      if (epoch !== parseEpochRef.current) return;
      setDataset(parsed);
    } catch (err) {
      if (epoch !== parseEpochRef.current) return;
      setDataset(null);
      setGlobalError(err instanceof Error ? err.message : 'Không thể phân tích dữ liệu CSV.');
    } finally {
      if (epoch === parseEpochRef.current) {
        setIsParsing(false);
      }
    }
  }, [getClient]);

  const handleFiles = useCallback(
    async (incoming: FileList | File[], explicitRole?: CsvFileRole) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      setGlobalError(null);
      setIntakeNotice(null);

      const zipFile = !explicitRole
        ? list.find((f) => f.name.toLowerCase().endsWith('.zip') || f.type === 'application/zip')
        : undefined;

      if (zipFile) {
        setIsParsing(true);
        try {
          const extracted = await getClient().extractZip(zipFile);
          const nextBuffers: Partial<Record<CsvFileRole, StoredCsvText>> = { ...buffersRef.current };
          const foundRoles: CsvFileRole[] = [];
          const updatedSlots: Partial<Record<CsvFileRole, FileSlotState>> = {};

          for (const role of CSV_ROLE_ORDER) {
            const entry = extracted.files[role];
            if (!entry) continue;
            foundRoles.push(role);
            nextBuffers[role] = {
              text: entry.text,
              fileName: entry.fileName,
              byteSize: entry.byteSize,
              rowCount: entry.rowCount,
              source: 'zip',
            };
            updatedSlots[role] = {
              role,
              status: 'ready',
              fileName: entry.fileName,
              byteSize: entry.byteSize,
              rowCount: entry.rowCount,
              errorMessage: null,
              source: 'zip',
            };
          }

          buffersRef.current = nextBuffers;
          if (foundRoles.length > 0) {
            setSlots((prev) => ({ ...prev, ...updatedSlots }));
          }

          if (foundRoles.length === 0) {
            setIsParsing(false);
            setGlobalError('File ZIP không chứa CSV hợp lệ (dataset_frames, pose_landmarks, hand_landmarks).');
            return;
          }

          const notes: string[] = [`Đã giải nén ${foundRoles.length} file từ ${zipFile.name}.`];
          if (!nextBuffers.hand_landmarks) {
            notes.push('Không có hand_landmarks.csv — trình phát chỉ hiển thị Pose 33 điểm.');
          }
          if (extracted.ignoredCsvNames.length > 0) {
            notes.push(`Đã bỏ qua file khác: ${extracted.ignoredCsvNames.join(', ')}.`);
          }
          setIntakeNotice(notes.join(' '));

          if (nextBuffers.dataset_frames && nextBuffers.pose_landmarks) {
            await triggerAutoParse();
          } else {
            setIsParsing(false);
            const missing: string[] = [];
            if (!nextBuffers.dataset_frames) missing.push('dataset_frames.csv');
            if (!nextBuffers.pose_landmarks) missing.push('pose_landmarks.csv');
            setGlobalError(`ZIP còn thiếu file bắt buộc: ${missing.join(', ')}.`);
          }
        } catch (err) {
          setIsParsing(false);
          setGlobalError(err instanceof Error ? err.message : 'Không thể đọc file ZIP.');
        }
        return;
      }

      // CSV mode: single or multiple files in arbitrary order
      const nextBuffers = { ...buffersRef.current };
      const unrecognized: string[] = [];
      const updatedSlots: Partial<Record<CsvFileRole, FileSlotState>> = {};

      for (const file of list) {
        try {
          const text = await file.text();
          const role = explicitRole ?? classifyCsvByHeaderAndName(file.name, text.slice(0, 2048));
          if (!role) {
            unrecognized.push(file.name);
            continue;
          }
          const rowCount = countCsvDataRows(text);
          nextBuffers[role] = {
            text,
            fileName: file.name,
            byteSize: file.size,
            rowCount,
            source: 'file',
          };
          updatedSlots[role] = {
            role,
            status: 'ready',
            fileName: file.name,
            byteSize: file.size,
            rowCount,
            errorMessage: null,
            source: 'file',
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Không thể đọc file CSV.';
          if (explicitRole) {
            updatedSlots[explicitRole] = {
              role: explicitRole,
              status: 'error',
              fileName: file.name,
              byteSize: file.size,
              rowCount: 0,
              errorMessage: message,
              source: 'file',
            };
          } else {
            unrecognized.push(`${file.name} (${message})`);
          }
        }
      }

      buffersRef.current = nextBuffers;
      if (Object.keys(updatedSlots).length > 0) {
        setSlots((prev) => ({ ...prev, ...updatedSlots }));
      }

      if (unrecognized.length > 0) {
        setGlobalError(`Không nhận diện được định dạng CSV: ${unrecognized.join(', ')}.`);
      }

      if (nextBuffers.dataset_frames && nextBuffers.pose_landmarks) {
        await triggerAutoParse();
      } else {
        setDataset(null);
      }
    },
    [getClient, triggerAutoParse],
  );

  const removeFile = useCallback(
    (role: CsvFileRole) => {
      const nextBuffers = { ...buffersRef.current };
      delete nextBuffers[role];
      buffersRef.current = nextBuffers;

      setSlots((prev) => ({
        ...prev,
        [role]: createEmptySlot(role),
      }));
      setGlobalError(null);
      setIntakeNotice(null);

      if (role === 'dataset_frames' || role === 'pose_landmarks') {
        parseEpochRef.current++;
        setDataset(null);
        setIsParsing(false);
      } else if (nextBuffers.dataset_frames && nextBuffers.pose_landmarks) {
        void triggerAutoParse();
      }
    },
    [triggerAutoParse],
  );

  const clearAll = useCallback(() => {
    parseEpochRef.current++;
    buffersRef.current = {};
    setSlots(createEmptySlots());
    setDataset(null);
    setIsParsing(false);
    setGlobalError(null);
    setIntakeNotice(null);
  }, []);

  const getRawCsvTexts = useCallback(
    () => ({
      framesCsv: buffersRef.current.dataset_frames?.text ?? null,
      poseCsv: buffersRef.current.pose_landmarks?.text ?? null,
      handCsv: buffersRef.current.hand_landmarks?.text ?? null,
    }),
    [],
  );

  return {
    slots,
    dataset,
    isParsing,
    globalError,
    intakeNotice,
    handleFiles,
    removeFile,
    clearAll,
    retryParse: triggerAutoParse,
    getRawCsvTexts,
    dispose,
  };
}

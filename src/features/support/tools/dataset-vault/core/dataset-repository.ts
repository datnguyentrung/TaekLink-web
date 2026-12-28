import type {
  CreateDatasetInput,
  DatasetListResponse,
  DatasetRecord,
  UpdateDatasetInput,
} from '../types';

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    if (data?.error) return data.error;
  } catch {
    // ignore JSON parse failure
  }
  return `Yêu cầu thất bại (HTTP ${res.status}).`;
}

async function encodeFilePayload(input: {
  sourceType?: 'zip' | 'csv';
  zipFile?: File;
  framesFile?: File;
  landmarksFile?: File;
}): Promise<Record<string, string>> {
  if (input.sourceType === 'zip') {
    if (!input.zipFile) {
      throw new Error('Vui lòng chọn 1 file ZIP chứa dataset_frames.csv và pose_landmarks.csv.');
    }
    const zipBase64 = arrayBufferToBase64(await input.zipFile.arrayBuffer());
    return { zipBase64 };
  }

  if (input.sourceType === 'csv') {
    if (!input.framesFile || !input.landmarksFile) {
      throw new Error('Bắt buộc phải chọn đủ cả 2 file dataset_frames.csv và pose_landmarks.csv.');
    }
    const [framesCsv, landmarksCsv] = await Promise.all([
      input.framesFile.text(),
      input.landmarksFile.text(),
    ]);
    return { framesCsv, landmarksCsv };
  }

  return {};
}

export async function listDatasets(): Promise<DatasetListResponse> {
  const res = await fetch('/__dataset-vault/datasets', { cache: 'no-store' });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return (await res.json()) as DatasetListResponse;
}

export async function createDataset(input: CreateDatasetInput): Promise<DatasetRecord> {
  const filePayload = await encodeFilePayload(input);
  const res = await fetch('/__dataset-vault/datasets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name,
      description: input.description ?? '',
      ...filePayload,
    }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const data = (await res.json()) as { dataset: DatasetRecord };
  return data.dataset;
}

export async function updateDataset(input: UpdateDatasetInput): Promise<DatasetRecord> {
  const filePayload = input.sourceType ? await encodeFilePayload(input) : {};
  const res = await fetch(`/__dataset-vault/datasets/${encodeURIComponent(input.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: input.name,
      description: input.description ?? '',
      ...filePayload,
    }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const data = (await res.json()) as { dataset: DatasetRecord };
  return data.dataset;
}

export async function deleteDataset(id: string): Promise<void> {
  const res = await fetch(`/__dataset-vault/datasets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
}

export async function exportMergedDatasetsZip(ids: readonly string[]): Promise<{
  blob: Blob;
  filename: string;
  totalFrames: number;
  totalLandmarks: number;
}> {
  const res = await fetch('/__dataset-vault/export', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const blob = await res.blob();
  const filename = res.headers.get('X-Dataset-Filename') || 'merged-dataset.zip';
  const totalFrames = Number(res.headers.get('X-Total-Frames') || 0);
  const totalLandmarks = Number(res.headers.get('X-Total-Landmarks') || 0);
  return { blob, filename, totalFrames, totalLandmarks };
}

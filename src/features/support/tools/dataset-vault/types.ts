export type DatasetSourceType = 'zip' | 'csv';

export interface DatasetRecord {
  id: string;
  name: string;
  description: string;
  folder: string;
  frameCount: number;
  poseDetectedCount: number;
  landmarkRowCount: number;
  framesBytes: number;
  landmarksBytes: number;
  sourceType: DatasetSourceType;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetPackageFiles {
  framesCsv: string;
  landmarksCsv: string;
  sourceType: DatasetSourceType;
  frameCount: number;
  poseDetectedCount: number;
  landmarkRowCount: number;
  framesBytes: number;
  landmarksBytes: number;
}

export interface DatasetListResponse {
  datasets: DatasetRecord[];
  rootDir: string;
}

export interface CreateDatasetInput {
  name: string;
  description?: string;
  sourceType: DatasetSourceType;
  zipFile?: File;
  framesFile?: File;
  landmarksFile?: File;
}

export interface UpdateDatasetInput {
  id: string;
  name: string;
  description?: string;
  sourceType?: DatasetSourceType;
  zipFile?: File;
  framesFile?: File;
  landmarksFile?: File;
}

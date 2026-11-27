import { javaHttpClient } from '@/services/http/http.client';

export type BranchCatalogItem = {
  branchId: number;
  name: string;
  address?: string | null;
  hotline?: string | null;
  status?: string | null;
};

export type CourseCatalogItem = {
  courseId: string;
  name: string;
  level?: string | null;
  capacity: number;
  currentStudentCount: number;
  status?: string | null;
};

export type TrainingPlanCatalogItem = {
  trainingPlanId: string;
  name: string;
  level?: string | null;
  durationMonths: number;
  includedSessionCount: number;
  basePrice?: number | null;
  finalPrice?: number | null;
  status?: string | null;
};

type PageResponse<T> = {
  content?: T[];
};

export async function fetchBranchesCatalog(size = 100): Promise<BranchCatalogItem[]> {
  const response = await javaHttpClient.get<PageResponse<BranchCatalogItem>>(
    `/branches?size=${size}`,
  );
  const items = Array.isArray(response?.data?.content) ? response.data.content : [];
  return [...items].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
}

export async function fetchCoursesCatalog(size = 100): Promise<CourseCatalogItem[]> {
  const response = await javaHttpClient.get<PageResponse<CourseCatalogItem>>(
    `/courses?size=${size}`,
  );
  return Array.isArray(response?.data?.content) ? response.data.content : [];
}

export async function fetchTrainingPlansCatalog(
  size = 100,
): Promise<TrainingPlanCatalogItem[]> {
  const response = await javaHttpClient.get<PageResponse<TrainingPlanCatalogItem>>(
    `/training-plans?size=${size}`,
  );
  return Array.isArray(response?.data?.content) ? response.data.content : [];
}

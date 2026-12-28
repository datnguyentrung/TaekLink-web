import type { TemplateRepository } from '../types';
import { POOMSAE_TEMPLATES_HEADER } from './template-store';

const STORAGE_KEY = 'taeklink.poomsae-templates.csv.v1';
const SEED_CSV = `${POOMSAE_TEMPLATES_HEADER}
TAEGEUK_1,1,AP_SEOGI,LEFT,ARAE_MAKKI,LEFT,NONE,NONE,LEFT
TAEGEUK_1,2,AP_SEOGI,RIGHT,MOMTONG_JIREUGI,RIGHT,NONE,NONE,LEFT
TAEGEUK_1,3,AP_SEOGI,RIGHT,ARAE_MAKKI,RIGHT,NONE,NONE,RIGHT
TAEGEUK_1,4,AP_SEOGI,LEFT,MOMTONG_JIREUGI,LEFT,NONE,NONE,RIGHT
`;

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    return data?.error || fallback;
  } catch {
    return fallback;
  }
}

export function createLocalDevRepository(): TemplateRepository {
  return {
    mode: 'local-file',
    filePath: 'data/poomsae_templates.csv',

    async loadCsv() {
      const res = await fetch('/__poomsae-templates/csv', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Không đọc được data/poomsae_templates.csv.'));
      }
      const data = (await res.json()) as { csv: string; updatedAt: string | null };
      return { csv: data.csv, updatedAt: data.updatedAt ?? null };
    },

    async saveCsv(csv: string) {
      const res = await fetch('/__poomsae-templates/csv', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv }),
      });
      if (!res.ok) {
        throw new Error(await readApiError(res, 'Không ghi được data/poomsae_templates.csv.'));
      }
      const data = (await res.json()) as { updatedAt: string; byteLength: number };
      return { updatedAt: data.updatedAt, byteLength: data.byteLength };
    },
  };
}

export function createBrowserFallbackRepository(): TemplateRepository {
  return {
    mode: 'browser-local',
    filePath: 'localStorage (tạm trên trình duyệt)',

    async loadCsv() {
      const saved = localStorage.getItem(STORAGE_KEY);
      return { csv: saved || SEED_CSV, updatedAt: null };
    },

    async saveCsv(csv: string) {
      localStorage.setItem(STORAGE_KEY, csv);
      return {
        updatedAt: new Date().toISOString(),
        byteLength: new TextEncoder().encode(csv).byteLength,
      };
    },
  };
}

export async function createTemplateRepository(): Promise<TemplateRepository> {
  const localRepo = createLocalDevRepository();
  try {
    const res = await fetch('/__poomsae-templates/csv', { cache: 'no-store' });
    if (res.ok) {
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        return localRepo;
      }
    }
  } catch {
    // Fall back to browser storage when local dev middleware is unavailable.
  }
  return createBrowserFallbackRepository();
}

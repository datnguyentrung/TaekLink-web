import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import {
  FRAMES_FILENAME,
  LANDMARKS_FILENAME,
  extractAndValidateDatasetPackage,
  mergeDatasetsToZipBytes,
  sanitizeDatasetId,
} from './src/features/support/tools/dataset-vault/core/dataset-package.ts';
import type { DatasetRecord } from './src/features/support/tools/dataset-vault/types.ts';

const ROOT_RELATIVE_DIR = 'data/datasets';
const REGISTRY_FILE = 'registry.json';
const LOCAL_HOSTS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const MAX_BODY_BYTES = 128 * 1024 * 1024;
const SAFE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, rejectBody) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        rejectBody(new Error('Dữ liệu tải lên vượt quá giới hạn 128 MB.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const parsed = raw ? (JSON.parse(raw) as unknown) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          rejectBody(new Error('JSON body không hợp lệ.'));
          return;
        }
        resolveBody(parsed as Record<string, unknown>);
      } catch {
        rejectBody(new Error('Không thể giải mã JSON body.'));
      }
    });

    req.on('error', (err) => rejectBody(err));
  });
}

function ensureStorageDir(absRoot: string): string {
  if (!existsSync(absRoot)) {
    mkdirSync(absRoot, { recursive: true });
  }
  const registryPath = join(absRoot, REGISTRY_FILE);
  if (!existsSync(registryPath)) {
    writeFileSync(registryPath, '[]\n', 'utf8');
  }
  return registryPath;
}

function readRegistry(absRoot: string): DatasetRecord[] {
  const registryPath = ensureStorageDir(absRoot);
  try {
    const raw = readFileSync(registryPath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as DatasetRecord[]) : [];
  } catch {
    return [];
  }
}

function writeRegistry(absRoot: string, records: DatasetRecord[]) {
  const registryPath = ensureStorageDir(absRoot);
  writeFileSync(registryPath, `${JSON.stringify(records, null, 2)}\n`, 'utf8');
}

function parsePackageFromBody(body: Record<string, unknown>) {
  const zipBase64 = typeof body.zipBase64 === 'string' && body.zipBase64 ? body.zipBase64 : undefined;
  const framesCsv = typeof body.framesCsv === 'string' ? body.framesCsv : undefined;
  const landmarksCsv = typeof body.landmarksCsv === 'string' ? body.landmarksCsv : undefined;

  if (zipBase64) {
    const zipBytes = new Uint8Array(Buffer.from(zipBase64, 'base64'));
    return extractAndValidateDatasetPackage({ zipBytes });
  }
  return extractAndValidateDatasetPackage({ framesCsv, landmarksCsv });
}

function writeDatasetFiles(absFolder: string, framesCsv: string, landmarksCsv: string) {
  if (!existsSync(absFolder)) {
    mkdirSync(absFolder, { recursive: true });
  }
  writeFileSync(join(absFolder, FRAMES_FILENAME), framesCsv, 'utf8');
  writeFileSync(join(absFolder, LANDMARKS_FILENAME), landmarksCsv, 'utf8');
}

export function datasetVaultPlugin(): Plugin {
  return {
    name: 'local-dataset-vault',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url?.split('?')[0] ?? '';
        if (!url.startsWith('/__dataset-vault/')) {
          return next();
        }

        const remote = req.socket.remoteAddress ?? '';
        if (!LOCAL_HOSTS.has(remote)) {
          return sendJson(res, 403, { error: 'Chỉ cho phép truy cập từ localhost.' });
        }

        const absRoot = resolve(ROOT_RELATIVE_DIR);

        try {
          if (url === '/__dataset-vault/datasets' && req.method === 'GET') {
            const datasets = readRegistry(absRoot);
            return sendJson(res, 200, { datasets, rootDir: ROOT_RELATIVE_DIR });
          }

          if (url === '/__dataset-vault/datasets' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const name = typeof body.name === 'string' ? body.name.trim() : '';
            const description = typeof body.description === 'string' ? body.description.trim() : '';

            if (!name) {
              return sendJson(res, 400, { error: 'Tên bộ dataset là bắt buộc.' });
            }

            const pkg = parsePackageFromBody(body);
            const records = readRegistry(absRoot);
            let id = sanitizeDatasetId(name);
            while (records.some((r) => r.id === id)) {
              id = `${id}-${Math.random().toString(36).slice(2, 5)}`;
            }

            const folder = `${ROOT_RELATIVE_DIR}/${id}`;
            writeDatasetFiles(join(absRoot, id), pkg.framesCsv, pkg.landmarksCsv);

            const now = new Date().toISOString();
            const record: DatasetRecord = {
              id,
              name,
              description,
              folder,
              frameCount: pkg.frameCount,
              poseDetectedCount: pkg.poseDetectedCount,
              landmarkRowCount: pkg.landmarkRowCount,
              framesBytes: pkg.framesBytes,
              landmarksBytes: pkg.landmarksBytes,
              sourceType: pkg.sourceType,
              createdAt: now,
              updatedAt: now,
            };

            records.unshift(record);
            writeRegistry(absRoot, records);
            return sendJson(res, 201, { dataset: record });
          }

          const idMatch = url.match(/^\/__dataset-vault\/datasets\/([^/]+)$/);
          if (idMatch) {
            const id = decodeURIComponent(idMatch[1]);
            if (!SAFE_ID_PATTERN.test(id)) {
              return sendJson(res, 400, { error: 'Mã dataset không hợp lệ.' });
            }

            const records = readRegistry(absRoot);
            const idx = records.findIndex((r) => r.id === id);
            if (idx < 0) {
              return sendJson(res, 404, { error: 'Không tìm thấy bộ dataset.' });
            }

            if (req.method === 'PUT') {
              const body = await readJsonBody(req);
              const name = typeof body.name === 'string' ? body.name.trim() : records[idx].name;
              const description =
                typeof body.description === 'string'
                  ? body.description.trim()
                  : records[idx].description;

              if (!name) {
                return sendJson(res, 400, { error: 'Tên bộ dataset không được để trống.' });
              }

              const hasReplacementFiles =
                Boolean(body.zipBase64) ||
                typeof body.framesCsv === 'string' ||
                typeof body.landmarksCsv === 'string';

              let updated: DatasetRecord = {
                ...records[idx],
                name,
                description,
                updatedAt: new Date().toISOString(),
              };

              if (hasReplacementFiles) {
                const pkg = parsePackageFromBody(body);
                writeDatasetFiles(join(absRoot, id), pkg.framesCsv, pkg.landmarksCsv);
                updated = {
                  ...updated,
                  frameCount: pkg.frameCount,
                  poseDetectedCount: pkg.poseDetectedCount,
                  landmarkRowCount: pkg.landmarkRowCount,
                  framesBytes: pkg.framesBytes,
                  landmarksBytes: pkg.landmarksBytes,
                  sourceType: pkg.sourceType,
                };
              }

              records[idx] = updated;
              writeRegistry(absRoot, records);
              return sendJson(res, 200, { dataset: updated });
            }

            if (req.method === 'DELETE') {
              const absFolder = join(absRoot, id);
              if (existsSync(absFolder)) {
                rmSync(absFolder, { recursive: true, force: true });
              }
              const nextRecords = records.filter((r) => r.id !== id);
              writeRegistry(absRoot, nextRecords);
              return sendJson(res, 200, { ok: true, id });
            }
          }

          if (url === '/__dataset-vault/export' && req.method === 'POST') {
            const body = await readJsonBody(req);
            const ids = Array.isArray(body.ids)
              ? body.ids.filter((x): x is string => typeof x === 'string' && SAFE_ID_PATTERN.test(x))
              : [];

            if (ids.length === 0) {
              return sendJson(res, 400, { error: 'Vui lòng chọn ít nhất 1 bộ dataset.' });
            }

            const records = readRegistry(absRoot);
            const selected = ids
              .map((id) => records.find((r) => r.id === id))
              .filter((r): r is DatasetRecord => Boolean(r));

            if (selected.length === 0) {
              return sendJson(res, 404, { error: 'Không tìm thấy dataset nào đã chọn.' });
            }

            const toMerge = selected.map((rec) => {
              const absFolder = join(absRoot, rec.id);
              const framesPath = join(absFolder, FRAMES_FILENAME);
              const landmarksPath = join(absFolder, LANDMARKS_FILENAME);
              if (!existsSync(framesPath) || !existsSync(landmarksPath)) {
                throw new Error(
                  `Bộ dataset "${rec.name}" bị thiếu file ${FRAMES_FILENAME} hoặc ${LANDMARKS_FILENAME} trên ổ đĩa.`,
                );
              }
              return {
                name: rec.name,
                framesCsv: readFileSync(framesPath, 'utf8'),
                landmarksCsv: readFileSync(landmarksPath, 'utf8'),
              };
            });

            const merged = mergeDatasetsToZipBytes(toMerge);
            const filename =
              selected.length === 1
                ? `${selected[0].id}.zip`
                : `merged-dataset-${selected.length}-sets-${Date.now().toString(36)}.zip`;

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/zip');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.setHeader('X-Dataset-Filename', filename);
            res.setHeader('X-Total-Frames', String(merged.totalFrames));
            res.setHeader('X-Total-Landmarks', String(merged.totalLandmarks));
            res.setHeader('Cache-Control', 'no-store');
            res.end(Buffer.from(merged.bytes));
            return;
          }

          return sendJson(res, 404, { error: 'Endpoint không tồn tại.' });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Lỗi xử lý lưu trữ dataset trên server local.';
          return sendJson(res, 400, { error: msg });
        }
      });
    },
  };
}
